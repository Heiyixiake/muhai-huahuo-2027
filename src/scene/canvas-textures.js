import { CanvasTexture, SRGBColorSpace } from 'three';

export function canvasTexture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'), width, height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export const glowTexture = canvasTexture(128, 128, (context) => {
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) {
    gradient.addColorStop(i / 10, `rgba(255,255,255,${(1 - i / 10) ** 3})`);
  }
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
});

export const shadowTexture = canvasTexture(128, 128, (context) => {
  const gradient = context.createRadialGradient(64, 64, 1, 64, 64, 64);
  gradient.addColorStop(0, '#190c1bea');
  gradient.addColorStop(0.55, '#19091780');
  gradient.addColorStop(1, '#19091700');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
});
