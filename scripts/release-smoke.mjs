#!/usr/bin/env node
// Read-only black-box smoke: never mutates remote DB, no keys printed.
// Usage: node scripts/release-smoke.mjs https://YOUR_REAL_DOMAIN
const raw=process.argv[2];
if (!raw) { console.error("Usage: node scripts/release-smoke.mjs https://host"); process.exit(2); }
const base=new URL(raw);
if (base.protocol!=="https:" && !(base.protocol==="http:" && ["localhost","127.0.0.1","[::1]"].includes(base.hostname))) {
  console.error("Remote smoke URLs must use HTTPS. HTTP allowed only on loopback."); process.exit(2);
}
async function probe(path,{method="GET",token,body}={}) {
  const response=await fetch(new URL(path,base),{
    method,redirect:"error",signal:AbortSignal.timeout(10_000),
    headers:{...(token?{Authorization:`Bearer ${token}`} : {}),...(body?{"Content-Type":"application/json"}:{})},
    ...(body?{body:JSON.stringify(body)}:{})
  });
  const json=await response.json().catch(()=>null);
  return {status:response.status,data:json};
}
function assertStatus(name,result,expected) {
  if(result.status!==expected)throw new Error(`${name}: HTTP ${result.status}; expected ${expected}`);
  console.log(`PASS ${name}: ${expected}`);
}
const tasks=[
  ["health","/api/health",200],
  ["public menu","/api/menu?page=1&limit=1",200],
  ["unauthenticated profile","/api/profile",401],
  ["unauthenticated manager","/api/manager/meals",401],
  ["unauthenticated kitchen","/api/kitchen/orders",401],
];
try {
  for(const [name,path,status] of tasks) {
    const result=await probe(path);
    assertStatus(name,result,status);
    if(name==="health" && (result.data?.ok!==true||result.data?.service!=="mealsync-api")) throw new Error("health body mismatch");
    if(name==="public menu" && (!Array.isArray(result.data?.items)||typeof result.data?.meta?.total!=="number")) throw new Error("menu pagination contract mismatch");
  }
  let roles=0;
  for(const role of ["CUSTOMER","KITCHEN","MANAGER"]) {
    const email=process.env[`SMOKE_${role}_EMAIL`];
    const password=process.env[`SMOKE_${role}_PASSWORD`];
    if(!email&&!password)continue;
    if(!email||!password)throw new Error(`Incomplete SMOKE_${role} credential pair`);
    const login=await probe("/api/auth/login",{method:"POST",body:{email,password}});
    assertStatus(`${role} login`,login,200);
    if(login.data?.user?.role!==role||!login.data?.token) throw new Error(`${role}: invalid login contract`);
    const token=login.data.token;
    assertStatus(`${role} profile`,await probe("/api/profile",{token}),200);
    if(role==="CUSTOMER") {
      assertStatus("customer cannot read manager",await probe("/api/manager/meals",{token}),403);
      assertStatus("customer cannot read kitchen",await probe("/api/kitchen/orders",{token}),403);
      assertStatus("customer orders",await probe("/api/orders?page=1&limit=1",{token}),200);
    } else if(role==="KITCHEN") {
      assertStatus("kitchen orders",await probe("/api/kitchen/orders?page=1&limit=1",{token}),200);
      const dash=await probe("/api/dashboard",{token});
      assertStatus("kitchen dashboard",dash,200);
      if(dash.data?.scope!=="OPERATIONS")throw new Error("kitchen dashboard scope mismatch");
    } else {
      assertStatus("manager meals",await probe("/api/manager/meals?page=1&limit=1",{token}),200);
      assertStatus("manager dashboard",await probe("/api/dashboard",{token}),200);
    }
    roles++;
  }
  console.log(`PASS read-only HTTP smoke; authenticated roles checked: ${roles}/3.`);
  if(roles<3) console.log("NOTE: Full release acceptance still requires all three role credentials + browser/Socket.IO/deployment persistence checks.");
} catch(error) {
  console.error(`FAIL read-only smoke: ${error.message}`);
  process.exitCode=1;
}
