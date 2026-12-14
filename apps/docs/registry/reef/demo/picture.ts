import type {Gpu,Frame,Surface,Target} from 'vgpu';
import {createReef,reefCamera} from '../reef';
import {createPresent} from '../../thumbnail-support/present';

export async function createReefPicture(gpu:Gpu, output:Target|Surface, camera={...reefCamera}) {
  const reef=await createReef(gpu,output.size);
  const present=createPresent(gpu);
  return {
    encode(frame:Frame,out:Target|Surface,t:number,dt:number) {
      if (reef.scene.size[0]!==out.size[0] || reef.scene.size[1]!==out.size[1]) reef.scene.resize(out.size);
      reef.encode(frame,t,dt,camera);
      present.encode(frame,out,reef.scene);
    },
    dispose() { present.dispose();reef.dispose(); },
  };
}
