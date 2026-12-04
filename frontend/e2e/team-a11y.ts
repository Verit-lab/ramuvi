import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";

export async function auditTeamSurface(page: Page, selector: string) {
  await expect(page.locator(selector)).toBeVisible();
  // Audit the settled view, not the transient opacity of the drawer opening.
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => a.playState === "running" && Number.isFinite(a.effect?.getComputedTiming().endTime)).length)).toBe(0);
  const axeSource = readFileSync(resolve(process.cwd(),"node_modules/axe-core/axe.min.js"),"utf8");
  await page.addScriptTag({content:axeSource});
  const violations = await page.evaluate(async target=>{
    const axe=(window as unknown as {axe:{run:(selector:string,options:object)=>Promise<{violations:Array<{id:string;impact:string;nodes:Array<{target:string[];failureSummary:string}>}>}>}}).axe;
    const result=await axe.run(target,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]}});
    return result.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}));
  },selector);
  console.log("TEAMS_A11Y",selector,JSON.stringify(violations));
  expect(violations.filter(v=>v.impact==="serious"||v.impact==="critical")).toEqual([]);
}
