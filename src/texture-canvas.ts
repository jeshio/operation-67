// Procedural textures share the same drawing code on the page and in the arena worker.
export function textureCanvas(){
  return typeof document==='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas');
}
export type TextureContext=CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D;
