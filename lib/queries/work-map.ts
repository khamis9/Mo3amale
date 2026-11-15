// Diagram geometry in pixels, with room for readable HTML cards around each ring.
/** Place commands in bounded rings, leaving space for cards and the central companion. */
export function workMapLayout(count:number) {
  const rings=Math.max(1,Math.ceil(count/6)),width=940+(rings-1)*340,height=420+(rings-1)*240;
  const center={x:width/2,y:height/2};
  const positions=Array.from({length:count},(_,i)=>{
    const ring=Math.floor(i/6),angle=(-90+(i%6)*60)*Math.PI/180;
    return {x:center.x+Math.cos(angle)*(290+ring*170),y:center.y+Math.sin(angle)*(130+ring*120)};
  });
  return {width,height,center,positions,rings};
}
