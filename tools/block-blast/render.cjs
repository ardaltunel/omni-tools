// Bake orthographic views of six rounded enamel blocks without a runtime 3D dependency.
// Run with Node 22+ from the repository root.
const { deflateSync, crc32 } = require('node:zlib');
const { writeFileSync } = require('node:fs');
const colors = [[9,210,179],[32,147,255],[163,81,254],[255,171,12],[255,66,98],[140,219,34]];
const size = 112, width = colors.length * size;
const pixels = Buffer.alloc((1 + 4 * width) * size);
const clamp = t => Math.max(0, Math.min(1, t));
const bell = t => Math.exp(-t*t);
function shade(x,y,color) {
    // Rounded rectangular cross section and extruded base.
    const u = Math.abs(x)-.704, v = Math.abs(y+.077)-.63;
    const r = Math.hypot(Math.max(0,u), Math.max(0,v));
    const d = Math.min(0, Math.max(u,v)) + r - .27;
    const edge = .63 + Math.sqrt(Math.max(0,.27**2 - Math.max(0,u)**2));
    if (Math.abs(x)>.974 || y < -edge-.077 || y > edge+.077) return null;
    let light, shine;
    if (d>0) {
        const t=(y+.077-edge)/.154;
        light=.68-.31*t-.15*x;
        shine=.16*bell((x+.76)/.09)+.11*bell((x-.78)/.05)+.18*bell((t-.12)/.06);
    } else {
        const nx = Math.sign(x)*(r ? Math.max(u,0)/r : +(u>v));
        const ny = Math.sign(y+.077)*(r ? Math.max(v,0)/r : +(u<=v));
        const angle = 1.46 * clamp((d+.215)/.215)**1.4;
        const a = Math.sin(angle)*nx+.09*x, b = Math.sin(angle)*ny+.09*y;
        const z = Math.sqrt(Math.max(0,1-a*a-b*b));
        light = .64+.41*z-.29*a-.37*b;
        shine = .54*bell((b+.34)/.19)*bell((a+.11)/.45)
              + .64*bell((b+.46)/.22)*bell((a+.48)/.27)
              + .36*bell((d+.055)/.024)
              + .25*bell((d+.195)/.026)
              + .28*bell((a-.64)/.18)*bell(b/.65)
              + .21*clamp((-y-.22*x+.07)*2)
              + .11*bell((y-.49)/.14)*bell(x/.63);
    }
    return color.map(c => {
        const value=clamp(c/255*light);
        return value+(1-value)*clamp(shine);
    });
}
for (const [i,color] of colors.entries()) {
    for(let y=0;y<size;y++) for(let x=0;x<size;x++){
        const sum=[0,0,0]; let count=0;
        for(let sy=0;sy<3;sy++) for(let sx=0;sx<3;sx++){
            const sample=shade((x+(sx+.5)/3)*2/size-1,(y+(sy+.5)/3)*2/size-1,color);
            if(sample){count++;sample.forEach((v,k)=>sum[k]+=v);}
        }
        const p=y*(1+4*width)+1+4*(i*size+x);
        if(count)sum.forEach((v,k)=>pixels[p+k]=Math.round(255*v/count));
        pixels[p+3]=Math.round(255*count/9);
    }
}
function uint(n){const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;}
function chunk(name,data){
    const body=Buffer.concat([Buffer.from(name),data]);
    return Buffer.concat([uint(data.length),body,uint(crc32(body))]);
}
writeFileSync(__dirname+'/enamel.png',Buffer.concat([
    Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([uint(width),uint(size),Buffer.from([8,6,0,0,0])])),
    chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))
]));
