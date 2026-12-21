import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

type Fixture={id:string;users:Record<string,{email:string;password:string}>;mealName:string;day:string;managerDay:string;managerMealName:string};
const fixture=JSON.parse(readFileSync(".e2e-fixture.json","utf-8")) as Fixture;
const hr=(date:string)=>{const [y,m,d]=date.split("-");return `${d}.${m}.${y}.`;};
const hrTime=(date:string,time:string)=>`${hr(date)} ${time}`;

async function login(page:import("@playwright/test").Page,role:"CUSTOMER"|"KITCHEN"|"MANAGER") {
  await page.goto("/login");
  await page.getByRole("textbox",{name:"Email"}).fill(fixture.users[role].email);
  await page.getByLabel("Lozinka").fill(fixture.users[role].password);
  await page.getByRole("button",{name:"Prijavi se"}).click();
  await expect(page.getByRole("button",{name:"Odjava"})).toBeVisible();
}

test("CUSTOMER → menu → cart → order → KITCHEN status → persisted CUSTOMER notification",async ({browser})=>{
  const c=await browser.newContext();
  const k=await browser.newContext();
  try {
    const customer=await c.newPage();
    await login(customer,"CUSTOMER");
    await customer.goto("/menu");
    await customer.getByRole("textbox",{name:"Datum jelovnika",exact:true}).fill(hr(fixture.day));
    await customer.getByRole("button",{name:"Učitaj jelovnik"}).click();
    const card=customer.locator(".meal-card").filter({has:customer.getByRole("heading",{name:fixture.mealName})});
    await expect(card).toBeVisible();
    await card.getByRole("button",{name:"Dodaj u košaricu"}).click();
    await customer.goto("/cart");
    await expect(customer.getByText(fixture.mealName)).toBeVisible();
    await expect(customer.getByRole("button",{name:"Potvrdi prednarudžbu"})).toBeEnabled();
    await customer.getByRole("button",{name:"Potvrdi prednarudžbu"}).click();
    await expect(customer).toHaveURL(/\/orders/);
    const heading=customer.getByRole("heading",{name:/Narudžba /}).first();
    await expect(heading).toBeVisible();
    const code=(await heading.textContent())!.replace(/^Narudžba\s+/,"").trim();
    expect(code.length).toBeGreaterThan(0);
    const kitchen=await k.newPage();
    await login(kitchen,"KITCHEN");
    await kitchen.goto("/kitchen");
    await kitchen.getByRole("searchbox",{name:"Korisnik ili broj narudžbe"}).fill(code);
    const row=kitchen.getByRole("row").filter({hasText:code});
    await expect(row).toBeVisible();
    await row.getByRole("button",{name:"U PRIPREMI"}).click();
    await expect(row.getByText("U PRIPREMI",{exact:true})).toBeVisible();
    await customer.goto("/orders");
    await customer.getByRole("searchbox",{name:"Pretraži broj narudžbe"}).fill(code);
    await expect(customer.getByText("U PRIPREMI",{exact:true})).toBeVisible();
    await customer.goto("/notifications");
    await expect(customer.getByRole("heading",{name:"Obavijesti"})).toBeVisible();
    await expect(customer.getByText("U PRIPREMI",{exact:true}).first()).toBeVisible();
    await customer.getByRole("button",{name:"Pročitano"}).first().click();
    await customer.reload();
    await expect(customer.getByRole("heading",{name:"Obavijesti"})).toBeVisible();
  } finally {await c.close();await k.close();}
});

test("authorization, manager UI CRUD and responsive navigation/theme smoke",async ({browser})=>{
  const anon=await browser.newContext();
  const a=await anon.newPage();
  await a.goto("/manager/meals");
  await expect(a).toHaveURL(/\/login/);
  await anon.close();
  const customerContext=await browser.newContext();
  const customer=await customerContext.newPage();
  await login(customer,"CUSTOMER");
  await customer.goto("/manager/meals");
  await expect(customer).not.toHaveURL(/\/manager\/meals/);
  await customerContext.close();
  const managerCtx=await browser.newContext();
  try {
    const manager=await managerCtx.newPage();
    await login(manager,"MANAGER");
    await manager.goto("/manager/meals");
    await manager.getByRole("textbox",{name:"Naziv"}).fill(fixture.managerMealName);
    await manager.getByRole("textbox",{name:"Datum",exact:true}).fill(hr(fixture.managerDay));
    await manager.getByRole("textbox",{name:"Opis"}).fill("Unos iz Playwright preglednika");
    await manager.getByRole("spinbutton",{name:"Porcije"}).fill("4");
    await manager.getByRole("checkbox",{name:new RegExp(`E2E Ingredient ${fixture.id}`)}).check();
    await manager.getByRole("button",{name:"Dodaj obrok"}).click();
    await expect(manager.getByText(fixture.managerMealName).first()).toBeVisible();
    await manager.goto("/manager/slots");
    await manager.getByRole("textbox",{name:"Početak",exact:true}).fill(hrTime(fixture.managerDay,"10:00"));
    await manager.getByRole("textbox",{name:"Kraj",exact:true}).fill(hrTime(fixture.managerDay,"10:30"));
    await manager.getByRole("button",{name:"Dodaj termin"}).click();
    await expect(manager.getByRole("status").filter({hasText:"spremljena"}).first()).toBeVisible();
    await manager.setViewportSize({width:390,height:844});
    const toggle=manager.getByRole("button",{name:/Otvori izbornik/});
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(manager.getByRole("button",{name:"Zatvori izbornik"})).toHaveAttribute("aria-expanded","true");
    const theme=manager.getByRole("button",{name:/Uključi (tamni|svijetli) način/});
    await theme.click();
    await expect(manager.locator("html")).toHaveAttribute("data-theme",/dark|light/);
  } finally {await managerCtx.close();}
});
