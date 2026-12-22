"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isSheet, type Corners, type Point } from "@/lib/documents/photo-scan";
import { openScanner } from "@/lib/documents/photo-scanner";
import { turned } from "@/lib/documents/signed-pages";

const NAMES = ["en haut à gauche", "en haut à droite", "en bas à droite", "en bas à gauche"];
const LENS = 120;
/** Shown size of the photo: sharp on a phone, light to draw. */
const SHOWN = 1400;

export type CleanedPhoto = { photo: HTMLCanvasElement; page: HTMLCanvasElement; corners?: Corners };

const wholePhoto = ({ width, height }: HTMLCanvasElement): Corners => [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];

/** The photo with the four corners of the sheet already placed: check them, move them if needed, get a clean scan. */
export function PhotoCorners({ photo: chosen, corners: placed, onDone }: { photo: HTMLCanvasElement; corners?: Corners; onDone: (result: CleanedPhoto) => void }) {
  const [photo, setPhoto] = useState(chosen);
  const [corners, setCorners] = useState<Corners | null>(placed ?? null);
  const [missing, setMissing] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [failed, setFailed] = useState(false);
  const [held, setHeld] = useState<number | null>(null);
  const scanner = useRef<ReturnType<typeof openScanner> | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const shown = useRef<HTMLCanvasElement>(null);
  const lens = useRef<HTMLCanvasElement>(null);
  const grip = useRef<Point>({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = shown.current!;
    const scale = Math.min(1, SHOWN / Math.max(photo.width, photo.height));
    canvas.width = Math.round(photo.width * scale);
    canvas.height = Math.round(photo.height * scale);
    canvas.getContext("2d")!.drawImage(photo, 0, 0, canvas.width, canvas.height);

    let current = true;
    const opened = openScanner(photo);
    scanner.current = opened;
    opened.corners.catch(() => null).then((found) => {
      if (!current) return;
      setCorners((before) => before ?? found ?? wholePhoto(photo));
      setMissing(!found);
    });
    return () => { current = false; opened.close(); };
  }, [photo]);

  // The magnifier shows what the finger hides.
  useEffect(() => {
    const context = lens.current?.getContext("2d");
    if (held === null || !corners || !context) return;
    const reach = Math.max(photo.width, photo.height) * 0.035;
    context.fillStyle = "#525252";
    context.fillRect(0, 0, LENS * 2, LENS * 2);
    context.drawImage(photo, corners[held].x - reach, corners[held].y - reach, reach * 2, reach * 2, 0, 0, LENS * 2, LENS * 2);
  }, [held, corners, photo]);

  const place = (index: number, x: number, y: number) => setCorners((all) => all && all.map((corner, i) => i === index
    ? { x: Math.min(photo.width, Math.max(0, x)), y: Math.min(photo.height, Math.max(0, y)) } : corner) as Corners);
  const pointerAt = (event: React.PointerEvent): Point => {
    const box = board.current!.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width * photo.width, y: (event.clientY - box.top) / box.height * photo.height };
  };

  const turn = () => {
    // The corners already moved follow the photo.
    const height = photo.height;
    setCorners((all) => all && [all[3], all[0], all[1], all[2]].map(({ x, y }) => ({ x: height - y, y: x })) as Corners);
    setPhoto(turned(photo));
  };
  const clean = async () => {
    if (!corners || !scanner.current) return;
    setCleaning(true);
    setFailed(false);
    try {
      onDone({ photo, corners, page: await scanner.current.clean(corners) });
    } catch {
      setFailed(true);
      setCleaning(false);
    }
  };

  const valid = !!corners && isSheet(corners);
  const outline = corners?.map(({ x, y }) => `${x},${y}`).join(" ");
  const line = Math.max(photo.width, photo.height) / 220;
  const ratio = photo.width / photo.height;

  return (
    <>
      {failed && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">La photo n’a pas pu être nettoyée. Réessayez ou gardez la photo d’origine.</p>}
      {missing && !failed && <p role="status" className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">Les bords de la feuille ne sont pas nets. Placez les 4 coins, ou continuez si la feuille remplit la photo.</p>}
      <div className="flex justify-center overflow-hidden rounded-xl bg-muted/60 p-6">
        <div ref={board} className="relative touch-none select-none" style={{ width: `min(100%, calc(56dvh * ${ratio}))`, aspectRatio: ratio }}>
          <canvas ref={shown} role="img" aria-label="Photo de la page signée" className="size-full rounded-sm" />
          {!corners && <span role="status" className="absolute inset-0 flex items-center justify-center bg-black/30"><Loader2 className="size-8 animate-spin text-white" aria-hidden /><span className="sr-only">Recherche de la feuille…</span></span>}
          {corners && (
            <svg viewBox={`0 0 ${photo.width} ${photo.height}`} className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden>
              <path fillRule="evenodd" className="fill-black/45" d={`M0 0H${photo.width}V${photo.height}H0Z M${outline!.replaceAll(" ", " L")}Z`} />
              <polygon points={outline} strokeWidth={line} strokeLinejoin="round" className={cn("fill-none", valid ? "stroke-green-500" : "stroke-red-500")} />
            </svg>
          )}
          {corners?.map((corner, index) => (
            <button key={index} type="button" disabled={cleaning} aria-label={`Coin ${NAMES[index]}`}
              className="group absolute flex size-12 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none items-center justify-center rounded-full outline-none active:cursor-grabbing"
              style={{ left: `${corner.x / photo.width * 100}%`, top: `${corner.y / photo.height * 100}%` }}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                const at = pointerAt(event);
                grip.current = { x: corner.x - at.x, y: corner.y - at.y };
                setHeld(index);
              }}
              onPointerMove={(event) => {
                if (held !== index) return;
                const at = pointerAt(event);
                place(index, at.x + grip.current.x, at.y + grip.current.y);
              }}
              onPointerUp={() => setHeld(null)} onPointerCancel={() => setHeld(null)}
              onKeyDown={(event) => {
                const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
                if (!by) return;
                event.preventDefault();
                const step = Math.max(photo.width, photo.height) / (event.shiftKey ? 50 : 400);
                place(index, corner.x + by[0] * step, corner.y + by[1] * step);
              }}>
              <span className={cn("size-6 rounded-full border-[3px] bg-white/70 shadow-md group-focus-visible:ring-4 group-focus-visible:ring-ring", valid ? "border-green-600" : "border-red-600", held === index && "opacity-0")} />
            </button>
          ))}
          {held !== null && corners && (
            <div aria-hidden className="pointer-events-none absolute z-10 overflow-hidden rounded-full border-4 border-white shadow-xl"
              style={{ width: LENS, height: LENS, left: `clamp(0px, calc(${corners[held].x / photo.width * 100}% - ${LENS / 2}px), calc(100% - ${LENS}px))`, top: `calc(${corners[held].y / photo.height * 100}% ${corners[held].y / photo.height < 0.35 ? "+ 36px" : `- ${LENS + 36}px`})` }}>
              <canvas ref={lens} width={LENS * 2} height={LENS * 2} className="size-full" />
              <span className="absolute left-1/2 top-1/2 h-7 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-green-600" />
              <span className="absolute left-1/2 top-1/2 h-0.5 w-7 -translate-x-1/2 -translate-y-1/2 bg-green-600" />
            </div>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button className="h-11 sm:order-3 sm:h-9" onClick={() => void clean()} disabled={!valid || cleaning}>
          {cleaning && <Loader2 className="size-4 animate-spin" />}{cleaning ? "Nettoyage…" : "Continuer"}
        </Button>
        <div className="flex items-center justify-between gap-2 sm:contents">
          <Button variant="ghost" className="h-11 px-2 text-muted-foreground sm:order-1 sm:mr-auto sm:h-9" onClick={() => onDone({ photo, page: photo })} disabled={cleaning}>Garder la photo d’origine</Button>
          <Button variant="ghost" size="icon" className="size-11 sm:order-2 sm:size-9" aria-label="Tourner la photo" title="Tourner la photo" onClick={turn} disabled={!corners || cleaning}><RotateCw /></Button>
        </div>
      </div>
    </>
  );
}
