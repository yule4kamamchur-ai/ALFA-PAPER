import test from "node:test";
import assert from "node:assert/strict";
import {createHandler} from "../worker/handler.js";
const home="https://alfa.test";
const fail=()=>assert.fail("static and denied routes do not fetch upstream");
test("only bundled static GET/HEAD paths are served",async()=>{
  const h=createHandler({"/":"<html>ALFA</html>","/app.js":"void 0"},{fetcher:fail});
  const a=await h.fetch(new Request(home+"/"));
  assert.equal(a.status,200);assert.match(await a.text(),/ALFA/);
  const b=await h.fetch(new Request(home+"/app.js",{method:"HEAD"}));
  assert.equal(b.status,200);assert.equal(await b.text(),"");
  assert.equal((await h.fetch(new Request(home+"/",{method:"POST"}))).status,405);
  assert.equal((await h.fetch(new Request(home+"/api/alfa/snapshot",{method:"POST"}))).status,404);
  assert.equal((await h.fetch(new Request(home+"/.openai/hosting.json"))).status,404);
});
