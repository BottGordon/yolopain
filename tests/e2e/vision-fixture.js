// Deterministic engineering fixture: these predictions are not measured accuracy.
export async function mockHandDetector(page) {
  // CI uses software graphics. Keep CSS effects from starving timing checks;
  // these are control/flow tests, not visual or graphics-performance benchmarks.
  await page.addInitScript(() => {
    // A small deterministic stream avoids hardware/fake-device frame pacing.
    // Both this video and the hand predictions below are synthetic test inputs.
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 120;
      const context = canvas.getContext('2d');
      let frame = 0;
      const stream = canvas.captureStream(0),
        track = stream.getVideoTracks()[0];
      const timer = setInterval(() => {
        context.fillStyle = `rgb(${frame++ % 255},40,65)`;
        context.fillRect(0, 0, 160, 120);
        track.requestFrame();
      }, 33);
      const stop = track.stop.bind(track);
      track.stop = () => {
        clearInterval(timer);
        stop();
      };
      return stream;
    };
    addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent =
        '*,*::before,*::after{animation:none!important;transition:none!important;backdrop-filter:none!important;filter:none!important}';
      document.head.append(style);
    });
  });
  await page.route('**/vision/mediapipe-worker.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `let mode='open';self.onmessage=({data:d})=>{
      if(d.type==='fixture-mode'){mode=d.mode;return;}
      if(d.type==='init'){postMessage({type:'ready'});return;}
      if(d.type==='frame'){
        d.bitmap.close();
        const hand=(x,y=0.5)=>{
          const points=Array.from({length:21},(_,i)=>({x:x+((i%4)-1.5)*0.015,y:y-Math.floor(i/4)*0.018,confidence:0.9}));
          points[0]={x,y:y+0.12,confidence:0.9};points[9]={x,y,confidence:0.9};
          points[4]={x:x-0.1,y:y-0.04,confidence:0.9};points[8]={x:x+0.04,y:y-0.12,confidence:0.9};points[12]={x:x+0.08,y:y-0.15,confidence:0.9};
          return {source:'synthetic test fixture',confidence:0.9,points};
        };
        let raw=[hand(0.25,mode==='drift'?0.55:0.5),hand(0.75,mode==='drift'?0.45:0.5)];
        if(mode==='missing')raw=[];
        if(mode==='one')raw=raw.slice(0,1);
        if(['ability','drift','turbo','brake'].includes(mode)){
          const h=raw[mode==='drift'||mode==='brake'?1:0],tip=mode==='turbo'||mode==='brake'?8:12;
          h.points[tip]={...h.points[4],x:h.points[4].x+0.005};
        }
        const enhanced=raw.map(h=>({...h,points:h.points.map(p=>({...p}))}));
        if(d.roi&&enhanced[0])enhanced[0].points[8].x+=0.002;
        postMessage({type:'result',raw,enhanced,crops:d.roi?[{x:0,y:0,width:1,height:1}]:[],timestampMs:d.timestampMs,fullFrameMs:1,detectorMs:d.roi?2:1,backend:'synthetic test fixture'});
      }};`,
    }),
  );
}

// Software WebGL can leave GPU work queued after rendering stops. These are
// timing/control tests, so release that context after constructing the real
// world. Physics, calibration, controls and the watchdog continue unchanged.
export async function stopRaceGraphics(frame) {
  await frame.parentFrame().evaluate(() => {
    // The welcome and picker also own software WebGL contexts. Releasing all
    // three avoids queued graphics work starving the synthetic camera timer.
    for (const canvas of document.querySelectorAll(
      '#gl, #racerShipCanvas canvas, #garageViewport canvas',
    )) {
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    }
  });
  await frame.evaluate(() => {
    const r = window.HoverlineDebug;
    r.composer = null;
    r.setupComposer = () => {
      r.composer = null;
    };
    r.renderer.render = () => {};
    r.renderer.forceContextLoss();
  });
}
