export const STARTER_GAME = `<!DOCTYPE html><meta charset=utf-8><title>HOP</title><style>html,body{margin:0;height:100%;background:#0A0A0A;overflow:hidden;touch-action:none}canvas{width:100%;height:100%;display:block;image-rendering:pixelated;touch-action:none}</style><canvas id=c width=320 height=200></canvas><script>
const c=document.getElementById('c'),g=c.getContext('2d');
let y=150,v=0,s=0,over=0,obs=[],t=0,run=0;
function boot(){y=150;v=0;s=0;over=0;obs=[];t=0;run=1}
function jump(){if(!run||over){boot();return}if(y>=148)v=-4.2}
addEventListener('keydown',e=>{const k=e.key.toLowerCase();if(e.code==='Space'||k==='arrowup'||k==='w'||k==='arrowdown'||k==='arrowleft'||k==='arrowright'){e.preventDefault();if(e.code==='Space'||k==='arrowup'||k==='w')jump()}if(k==='r')boot()});
addEventListener('pointerdown',jump);
function loop(){
if(run&&!over){t++;v+=.18;y+=v;if(y>150){y=150;v=0}if(t%86===0)obs.push({x:330,w:8+(t/86%3|0)*5});obs.forEach(o=>o.x-=2.15);obs=obs.filter(o=>o.x>-20);for(const o of obs)if(o.x<46&&o.x+o.w>30&&y>140)over=1;if(!over)s=t/8|0}
g.fillStyle='#0A0A0A';g.fillRect(0,0,320,200);g.fillStyle='#141414';for(let i=4;i<320;i+=8)g.fillRect(i,188,1,1);
g.fillStyle='#FF5500';g.fillRect(0,166,320,2);for(const o of obs)g.fillRect(o.x,150,o.w,16);
g.fillStyle='#F2F0EB';g.fillRect(32,y-14,12,14);g.font='8px ui-monospace,monospace';g.fillText('SCORE '+String(s).padStart(4,'0'),8,14);
if(!run){g.fillText('SPACE / TAP TO START',96,100)}
if(over){g.fillStyle='#FF5500';g.font='12px ui-monospace,monospace';g.fillText('GAME OVER',112,92);g.fillStyle='#F2F0EB';g.font='8px ui-monospace,monospace';g.fillText('SPACE / TAP',124,108)}
requestAnimationFrame(loop)}
loop();
</script>`;
