import tracking from "./passes/track.wgsl";
import {compute,draw,effect,sampler,storage,target,type Frame,type Gpu,type StorageBuffer,type Surface,type Target} from 'vgpu';
import {createPyramidBloom} from '../../pyramid-bloom/pyramid-bloom';
import lighting from './passes/light.wgsl';
import grading from './passes/grade.wgsl';
import {createStableFluids} from '../../stable-fluids/stable-fluids';
import {createBoids} from '../../boids/boids';
import {fish, shark, reefGarden, sequence} from './geometry';
import water from './passes/water.wgsl';
import fauna from './passes/fauna.wgsl';
import garden from './passes/garden.wgsl';
import dust from './passes/dust.wgsl';

const count=2304;
export function reefSeed() {
  const positions=new Float32Array(4*count), velocities=new Float32Array(4*count);
  const rand=sequence(893);
  // Rejection sample a curved, tapered shoal with a gap between bodies.
  const bins = new Map<number,number[]>();
  for (let i=0;i<count;) {
    const x=19*(rand()-0.5), z=7*(rand()-0.5), y=4.5*(rand()-0.5);
    if ((x/10)**2+(y/2.35)**2+(z/3.65)**2>1) continue;
    const t=x*0.34+z*0.29;
    const px=15+x, py=6+y+1.25*Math.sin(t)+0.27*z, pz=14+z+2.3*Math.cos(t);
    const cell=Math.floor(px/0.35)+128*Math.floor(py/0.35)+16384*Math.floor(pz/0.35);
    let clear=true;
    for (let a=-1;a<=1;a++) for(let b=-1;b<=1;b++) for(let c=-1;c<=1;c++) {
      const others=bins.get(cell+a+128*b+16384*c);
      if (others) for (const j of others) {
        if (Math.hypot(positions[j]!-px,positions[j+1]!-py,positions[j+2]!-pz)<0.35) clear=false;
      }
    }
    if (!clear) continue;
    bins.set(cell,[...(bins.get(cell)??[]),4*i]);
    positions.set([px,py,pz,0],4*i);
    velocities.set([1.35+rand()*0.25,0.6*Math.cos(t),-1.12*Math.sin(t)],4*i);
    i++;
  }
  return {positions,velocities};
}
export interface ReefCamera { yaw:number; distance:number; pitch:number; light:number }
export const reefCamera:ReefCamera={yaw:0,distance:14,pitch:0.07,light:1};
export async function createReef(gpu:Gpu,size:readonly [number,number]) {
  const school=await createBoids(gpu,{...reefSeed(),radius:1.15,size:[31.05,13.8,31.05],maxSpeed:1.8});
  // Eight cells per metre in the 16 m patch centred on the channel.
  const sand=await createStableFluids(gpu,{size:128,cycles:1,confinement:1.2});
  // The surfaces, multisampled; alpha carries the distance from the eye for the water pass.
  // Dawn's compatibility mode cannot multisample rgba16float; those devices render without MSAA.
  const msaa=!gpu.device.isCompatibilityMode;
  const surfaces=target(gpu,{size:[...size],format:'rgba16float',depth:'depth32float',msaa,label:'reef-surfaces'});
  // Radiance after the water: what the bloom and the tone curve read.
  const scene=target(gpu,{size:[...size],format:'rgba16float',label:'reef-scene'});
  // The sun's view of every caster, for shadows on the reef and the shafts in the water.
  const shadows=target(gpu,{size:[2048,2048],format:'r32float',depth:'depth32float',label:'reef-shadows'});
  const shadowMap=shadows;
  const shadowCompare=sampler(gpu,{compare:'less-equal',minFilter:'linear',magFilter:'linear',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge'});
  const linear=sampler(gpu,{minFilter:'linear',magFilter:'linear',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge'});
  const bloom=createPyramidBloom(gpu,{size,levels:6,intensity:0.07,fireflySuppression:true});
  const buffers:StorageBuffer[]=[];
  function upload(data:Float32Array<ArrayBuffer>) {
    const buffer=storage(gpu,data.byteLength,'read-write');
    buffer.write(data); buffers.push(buffer); return buffer;
  }
  const view = upload(new Float32Array(16)), predatorView = upload(new Float32Array(16));
  const follow = compute(gpu,tracking,{set:{small:view,large:predatorView}});
  await follow.compile();
  const rocks=reefGarden();
  // The caster pass also writes its depth to the colour target, for loads on compatibility-mode devices.
  const lit={shadowMap,shadowCompare,shadowDepths:shadows.color};
  const casterDepth={compare:'less' as const};
  const shadowEntry={vertex:'vs_shadow',fragment:'fs_shadow'};
  const rockMesh=upload(rocks), fishMesh=upload(fish), sharkMesh=upload(shark);
  const sea=draw(gpu,{shader:water,vertices:3,depth:false});
  const coral=draw(gpu,{shader:garden,vertices:rocks.length/8,set:{mesh:rockMesh,...lit},depth:{compare:'less'}});
  const shoal=draw(gpu,{shader:fauna,vertices:fish.length/8,instances:count,set:{mesh:fishMesh,...lit},depth:{compare:'less'}});
  const hunter=draw(gpu,{shader:fauna,vertices:shark.length/8,set:{mesh:sharkMesh,...lit},depth:{compare:'less'}});
  const coralCaster=draw(gpu,{shader:garden,entry:shadowEntry,vertices:rocks.length/8,set:{mesh:rockMesh},depth:casterDepth});
  const shoalCaster=draw(gpu,{shader:fauna,entry:shadowEntry,vertices:fish.length/8,instances:count,set:{mesh:fishMesh},depth:casterDepth});
  const hunterCaster=draw(gpu,{shader:fauna,entry:shadowEntry,vertices:shark.length/8,set:{mesh:sharkMesh},depth:casterDepth});
  const waterLight=effect(gpu,lighting,{label:'reef-water-light',set:{surfaces,shadowMap,shadowCompare}});
  const plankton=draw(gpu,{shader:dust,vertices:6,instances:2400,depth:false,blend:'additive'});
  const finish=effect(gpu,grading,{label:'reef-grade',set:{linear}});
  const exposure=1.0;
  return {scene,
    encode(frame:Frame,time:number,dt:number,camera=reefCamera) {
      const {yaw,distance,pitch,light}=camera;
      // Keep the eye above the sand: a long distance with a low pitch would otherwise put it under the bed.
      const eye=[15+distance*Math.sin(yaw),Math.max(0.8,5.35+distance*Math.sin(pitch)),14+distance*Math.cos(yaw)];
      const predator:[number,number,number,number]=[15+6*Math.cos(0.21*time+1),4.05+0.42*Math.sin(time*0.7),14+4*Math.sin(0.21*time+1),1.65];
      school.set({goal:[15+8*Math.sin(time*0.37+1.45),6.2+Math.sin(time*0.48),14+5*Math.cos(time*0.37+1.45)],obstacle:predator});
      if (dt>0) {
        const delta=Math.min(dt,0.04);
        school.encode(frame,delta);
        // Only the shark's passes over bare sand disturb the bed. Alternate
        // the lateral impulse as the tail moves, leaving two rolling eddies.
        const phase=time*0.21+1;
        const x=predator[0]+1.15*Math.sin(phase), z=predator[2]-0.78*Math.cos(phase);
        if (Math.abs(x-15)<3.4) {
          sand.splat({position:[8*(x-7),8*(z-6)], radius:3.8,
            force:[18*delta*Math.sin(phase),54*delta*Math.sin(time*4)],dye:2.8*delta});
        }
        sand.encode(frame,delta);
      }
      const cameraState={eye,time,predator,size:[...scene.size],light,large:0,focus:[15,5.35,14],pad:0};
      follow.set({points:school.positions,camera:cameraState});
      frame.computePass({label:'reef-camera'},pass=>pass.dispatch(follow,1));
      sea.set({view,sediment:sand.state,...lit});coral.set({view});coralCaster.set({view});
      const agents={positions:school.positions,velocities:school.velocities};
      shoal.set({...agents,view});hunter.set({...agents,view:predatorView});
      shoalCaster.set({...agents,view});hunterCaster.set({...agents,view:predatorView});
      frame.pass({target:shadows,clear:[1,1,1,1],clearDepth:1},pass=>{
        pass.draw(coralCaster);pass.draw(shoalCaster);pass.draw(hunterCaster);
      });
      frame.pass({target:surfaces,clearDepth:1},pass=>{
        pass.draw(sea);pass.draw(coral);pass.draw(shoal);pass.draw(hunter);
      });
      waterLight.set({view});
      plankton.set({view,surfaces});
      frame.pass({target:scene},pass=>{pass.draw(waterLight);pass.draw(plankton);});
    },
    /** Bloom, exposure and the tone curve, from `scene` into a display target or the canvas. */
    present(frame:Frame,output:Target|Surface) {
      bloom.encodeBloom(frame,scene);
      finish.set({hdr:scene,glow:bloom.texture,grade:{bloomScale:bloom.scale,bloom:0.07,exposure,encode:output.format.endsWith('-srgb')?0:1}});
      frame.pass(output,finish);
    },
    resize(next:readonly [number,number]) {
      surfaces.resize(next);scene.resize(next);bloom.resize(next);
    },
    dispose() {
      for(const item of [sea,coral,shoal,hunter,plankton,coralCaster,shoalCaster,hunterCaster]) item.dispose();
      waterLight.dispose();finish.dispose();bloom.dispose();
      follow.dispose();
      sand.dispose();
      school.dispose();
      for (const b of buffers) (b as {destroy?:()=>void}).destroy?.();
      for (const t of [scene,surfaces,shadows]) (t as {destroy?:()=>void}).destroy?.();
    },
  };
}
