const { chromium } = require('playwright');
// 사용: node tools/dev/shot.js <폴더> — <폴더>/pv_before.html·pv_after.html을 폰 폭(410)·2배로 찍어 pv_*.png (미리보기 그림 먼저 보여 줄 때)
(async()=>{const b=await chromium.launch();for(const n of ['before','after']){const p=await b.newPage({viewport:{width:410,height:300},deviceScaleFactor:2});await p.goto('file://'+process.argv[2]+'/pv_'+n+'.html');await p.screenshot({path:process.argv[2]+'/pv_'+n+'.png'});}await b.close();})();
