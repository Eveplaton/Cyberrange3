import { chromium } from "playwright-core"
import {pathToFileURL} from "node:url"
const browser=await chromium.launch({channel:"chrome",headless:true})
try {
const p=await browser.newPage({viewport:{width:1040,height:660}})
p.setDefaultTimeout(5000)
p.on("pageerror",e=>console.error(e.message))
await p.goto(pathToFileURL("preview/dist/Wagner.html").href)
const canvas=p.locator(".wgOrb")
await canvas.waitFor()
const capture=()=>canvas.evaluate(c=>c.toDataURL())
const before=await capture()
await p.mouse.move(800,280);await p.waitForTimeout(380)
if(before===await capture())throw Error("static")
await p.screenshot({path:"preview/dist/Wagner-orb-stage.png"})
for(const [label,state] of [["思考","think"],["完成","cheer"],["休眠","sleep"],["待机","idle"],["试听语音联动","talk"]]){
 await p.getByText(label).click()
 await p.locator('[data-phase="'+state+'"]').waitFor()
}
await p.getByText("停止播放").click()
await p.getByText("浅色").click()
await p.setViewportSize({width:360,height:800})
await p.waitForTimeout(250)
await p.screenshot({path:"preview/dist/Wagner-orb-light.png"})
if(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error("overflow")
console.log("PASS motion, modes, voice, mobile")
} finally {await browser.close()}