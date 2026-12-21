import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { test } from "node:test";
import assert from "node:assert/strict";

async function check({breakHealth=false}={}) {
  const server=createServer((req,res)=>{
    const path=req.url.split("?")[0];
    let status=200,body={};
    if(path==="/api/health")body=breakHealth?{ok:false}:{ok:true,service:"mealsync-api"};
    else if(path==="/api/menu")body={items:[],meta:{page:1,limit:1,total:0,pages:0}};
    else if(["/api/profile","/api/manager/meals","/api/kitchen/orders"].includes(path)) { status=401;body={error:{code:"UNAUTHENTICATED",message:"Auth required"}}; }
    else { status=404;body={error:{code:"NOT_FOUND"}}; }
    res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(body));
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const port=server.address().port;
  const child=spawn(process.execPath,["scripts/release-smoke.mjs",`http://127.0.0.1:${port}`],{cwd:process.cwd(),env:{...process.env,SMOKE_CUSTOMER_EMAIL:"",SMOKE_CUSTOMER_PASSWORD:"",SMOKE_KITCHEN_EMAIL:"",SMOKE_KITCHEN_PASSWORD:"",SMOKE_MANAGER_EMAIL:"",SMOKE_MANAGER_PASSWORD:""},stdio:["ignore","pipe","pipe"]});
  const chunks=[];
  child.stdout.on("data",x=>chunks.push(x));child.stderr.on("data",x=>chunks.push(x));
  const [code]=await once(child,"exit");
  server.close();await once(server,"close");
  return {code,out:Buffer.concat(chunks).toString("utf8")};
}
test("read-only contract smoke succeeds on matching black-box API",async()=>{
  const result=await check();assert.equal(result.code,0,result.out);assert.match(result.out,/PASS read-only HTTP smoke/);
});
test("contract smoke fails when liveness body is dishonest",async()=>{
  const result=await check({breakHealth:true});assert.equal(result.code,1,result.out);assert.match(result.out,/health body mismatch/);
});
