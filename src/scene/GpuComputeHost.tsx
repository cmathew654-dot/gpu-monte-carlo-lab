/**
 * GpuComputeHost.tsx — Headless WebGPU compute host with clean CPU worker fallback.
 *
 * Initializes Three.js WebGPURenderer against a minimal 1×1 hidden canvas solely
 * to drive compute shaders and buffer readbacks in SimDriver, without running
 * any 3D render loop. Falls back cleanly to the CPU Web Worker when WebGPU is
 * unavailable or device initialization fails.
 */
import { useEffect, useRef, useState } from 'react';
import { WebGPURenderer } from 'three/webgpu';
import { hasWebGPU, useSimStore } from '../store/simStore';
import { installDiagOverlay } from '../ui/diagOverlay';
import { useCpuSim } from '../ui/useCpuSim';
import { SimDriver } from './SimDriver';

export function GpuComputeHost() {
  const mode = useSimStore((s) => s.mode);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [renderer, setRenderer] = useState<WebGPURenderer | null>(null);

  useCpuSim();

  useEffect(() => {
    if (!hasWebGPU() || mode === 'cpu') {
      return;
    }

    installDiagOverlay();
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let instance: WebGPURenderer | null = null;

    void (async () => {
      try {
        const nextRenderer = new WebGPURenderer({
          canvas,
          antialias: false,
        });
        await nextRenderer.init();
        if (cancelled) {
          nextRenderer.dispose();
          return;
        }
        instance = nextRenderer;

        const device = (
          nextRenderer as unknown as {
            backend?: {
              device?: {
                lost: Promise<{ reason?: string; message?: string }>;
              };
            };
          }
        ).backend?.device;
        if (device) {
          void device.lost.then((info) => {
            if (!cancelled) {
              console.error('[GpuComputeHost] WebGPU device lost:', info);
              useSimStore.getState().setMode('cpu');
            }
          });
        }

        setRenderer(nextRenderer);
      } catch {
        if (!cancelled) {
          useSimStore.getState().setMode('cpu');
        }
      }
    })();

    return () => {
      cancelled = true;
      setRenderer(null);
      if (instance) {
        instance.dispose();
        instance = null;
      }
    };
  }, [mode]);

  return (
    <>
      <canvas
        ref={canvasRef}
        width={1}
        height={1}
        aria-hidden="true"
        style={{
          position: 'fixed',
          width: 1,
          height: 1,
          opacity: 0,
          pointerEvents: 'none',
        }}
      />
      {mode === 'gpu' && renderer !== null && <SimDriver renderer={renderer} />}
    </>
  );
}
