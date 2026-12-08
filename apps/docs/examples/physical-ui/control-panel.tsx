'use client';

// The panel's DOM: layout, text, icons, focus and input. Every control is a
// native element or an ARIA widget with keyboard support; its `data-surface`
// box is what the canvas moulds and lights underneath, so the controls draw
// no backgrounds of their own. React re-renders only when a setting changes.

import { useId, useRef, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

import { clamp01, kelvin, PRESETS, type PanelStore, type PresetId, type SwitchKey, type ValueKey } from './store';
import { THUMB_RADIUS } from './surfaces';

const FOCUS = 'outline-hidden focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-solid focus-visible:outline-[#ff5a14]';
const ENGRAVED = '[text-shadow:0_1px_0_rgba(255,255,255,0.55)]';
const LABEL = `text-[11px] font-semibold uppercase tracking-[0.22em] text-[#6d675f] ${ENGRAVED}`;
const RANGE_STEPS = 1000;

function usePanel(store: PanelStore) {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}

function stepFor(event: KeyboardEvent): number | 'min' | 'max' | null {
  switch (event.key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return 0.01;
    case 'ArrowLeft':
    case 'ArrowDown':
      return -0.01;
    case 'PageUp':
      return 0.1;
    case 'PageDown':
      return -0.1;
    case 'Home':
      return 'min';
    case 'End':
      return 'max';
    default:
      return null;
  }
}

function nudge(current: number, step: number | 'min' | 'max'): number {
  if (step === 'min') return 0;
  if (step === 'max') return 1;
  return clamp01(Math.round((current + step) * 100) / 100);
}

function Panel({ title, children }: { title: string; children: ReactNode | ((headingId: string) => ReactNode) }) {
  const id = useId();
  return (
    <section data-surface="panel" aria-labelledby={id} className="relative rounded-[30px] px-6 pt-6 pb-8 sm:px-8">
      <h2 id={id} className={`mb-6 ${LABEL}`}>
        {title}
      </h2>
      {typeof children === 'function' ? children(id) : children}
    </section>
  );
}

function Slider({ store, control, label, readout }: { store: PanelStore; control: ValueKey; label: string; readout: (value: number) => string }) {
  const value = usePanel(store)[control];
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-4 text-[13px] font-medium text-[#45413b]">
        <label htmlFor={id} className={ENGRAVED}>
          {label}
        </label>
        <output htmlFor={id} className={`tabular-nums text-[#77716a] ${ENGRAVED}`}>
          {readout(value)}
        </output>
      </div>
      {/* Transparent native range: the canvas paints its groove and thumb, the
          browser keeps pointer, touch and keyboard behaviour. */}
      <input
        id={id}
        type="range"
        min={0}
        max={RANGE_STEPS}
        step={1}
        value={Math.round(value * RANGE_STEPS)}
        aria-valuetext={readout(value)}
        data-surface="slider"
        data-control={control}
        onChange={(event) => store.setValue(control, Number(event.currentTarget.value) / RANGE_STEPS)}
        onKeyDown={(event) => {
          const step = stepFor(event);
          if (step === null) return;
          event.preventDefault();
          store.setValue(control, nudge(value, step));
        }}
        style={{ ['--thumb' as string]: `${THUMB_RADIUS * 2}px` }}
        className={`block h-10 w-full cursor-pointer appearance-none rounded-full bg-transparent ${FOCUS}
          [&::-webkit-slider-runnable-track]:h-full [&::-webkit-slider-runnable-track]:bg-transparent
          [&::-webkit-slider-thumb]:size-(--thumb) [&::-webkit-slider-thumb]:mt-[calc((2.5rem-var(--thumb))/2)] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-transparent
          [&::-moz-range-track]:bg-transparent [&::-moz-range-thumb]:size-(--thumb) [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-transparent`}
      />
    </div>
  );
}

function Switch({ store, control, label }: { store: PanelStore; control: SwitchKey; label: string }) {
  const on = usePanel(store)[control];
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      {/* A label for the button: clicking the text flips the switch too. */}
      <label htmlFor={id} className={`cursor-pointer text-[13px] font-medium text-[#45413b] ${ENGRAVED}`}>
        {label}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={on}
        data-surface="switch"
        data-control={control}
        onClick={() => store.toggle(control)}
        className={`h-[30px] w-[56px] shrink-0 cursor-pointer rounded-full ${FOCUS}`}
      />
    </div>
  );
}

const SWEEP = 1.5 * Math.PI;

/** Clockwise angle from 12 o'clock of a point relative to the knob's centre. */
function dialAngle(event: PointerEvent<HTMLElement>): { angle: number; distance: number } {
  const box = event.currentTarget.getBoundingClientRect();
  const x = event.clientX - (box.left + box.width / 2);
  const y = event.clientY - (box.top + box.height / 2);
  return { angle: Math.atan2(x, -y), distance: Math.hypot(x, y) };
}

function Knob({ store }: { store: PanelStore }) {
  const value = usePanel(store).temperature;
  const drag = useRef<{ pointer: number; angle: number } | null>(null);
  const id = useId();
  const temperature = `${kelvin(value)} K`;
  return (
    <div className="flex flex-col items-center gap-1">
      {/* The padding leaves room for the LED ring the canvas paints around the dial. */}
      <div className="p-[34px]">
        <div
          role="slider"
          tabIndex={0}
          aria-labelledby={id}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(value * 100)}
          aria-valuetext={`${kelvin(value)} kelvin`}
          aria-orientation="horizontal"
          data-surface="knob"
          data-control="temperature"
          className={`size-[136px] cursor-grab touch-none rounded-full active:cursor-grabbing ${FOCUS}`}
          onKeyDown={(event) => {
            const step = stepFor(event);
            if (step === null) return;
            event.preventDefault();
            store.setValue('temperature', nudge(value, step));
          }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { pointer: event.pointerId, angle: dialAngle(event).angle };
          }}
          onPointerMove={(event) => {
            const current = drag.current;
            if (!current || current.pointer !== event.pointerId) return;
            const { angle, distance } = dialAngle(event);
            // Turning near the centre is ill-defined; wait until the pointer leaves it.
            if (distance < 14) return;
            let delta = angle - current.angle;
            if (delta > Math.PI) delta -= 2 * Math.PI;
            if (delta < -Math.PI) delta += 2 * Math.PI;
            current.angle = angle;
            store.setValue('temperature', store.getState().temperature + delta / SWEEP);
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        />
      </div>
      <output className={`text-[15px] font-semibold tabular-nums text-[#45413b] ${ENGRAVED}`}>{temperature}</output>
      <span id={id} className={LABEL}>
        Temperature
      </span>
    </div>
  );
}

function PresetIcon({ id }: { id: PresetId }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6">
      {id === 'morning' && (
        <g {...common}>
          <path d="M5 17a7 7 0 0 1 14 0" />
          <path d="M3 20h18M12 3v4M9.5 5.5 12 3l2.5 2.5" />
        </g>
      )}
      {id === 'noon' && (
        <g {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
        </g>
      )}
      {id === 'dusk' && (
        <g {...common}>
          <path d="M5 17a7 7 0 0 1 14 0" />
          <path d="M3 20h18M12 3v4M9.5 4.5 12 7l2.5-2.5" />
        </g>
      )}
      {id === 'night' && (
        <g {...common}>
          <path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z" />
        </g>
      )}
    </svg>
  );
}

/** Arrow keys move through the presets and select as they go (the radio-group pattern). */
function presetStep(event: KeyboardEvent): number {
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') return 1;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') return -1;
  return 0;
}

function PresetKeys({ store, labelledBy }: { store: PanelStore; labelledBy: string }) {
  const selected = usePanel(store).preset;
  const keys = useRef<(HTMLButtonElement | null)[]>([]);
  // One tab stop for the group: the selected key, or the first while the lamp is custom.
  const tabStop = Math.max(0, PRESETS.findIndex((preset) => preset.id === selected));
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      {PRESETS.map((preset, index) => (
        <button
          key={preset.id}
          ref={(element) => {
            keys.current[index] = element;
          }}
          type="button"
          role="radio"
          aria-checked={selected === preset.id}
          tabIndex={index === tabStop ? 0 : -1}
          data-surface="key"
          data-control={preset.id}
          onClick={() => store.applyPreset(preset.id)}
          onKeyDown={(event) => {
            const step = presetStep(event);
            if (!step) return;
            event.preventDefault();
            const next = (index + step + PRESETS.length) % PRESETS.length;
            store.applyPreset(PRESETS[next]!.id);
            keys.current[next]?.focus();
          }}
          className={`group flex h-[88px] cursor-pointer flex-col items-center justify-end gap-2 rounded-[16px] pb-4 text-[#4a463f] ${FOCUS}`}
        >
          <span className={`flex flex-col items-center gap-2 transition-transform duration-100 group-active:translate-y-px group-active:scale-[0.97] ${ENGRAVED}`}>
            <PresetIcon id={preset.id} />
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em]">{preset.label}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

export function ControlPanel({ store }: { store: PanelStore }) {
  return (
    <div className="relative mx-auto flex w-full max-w-[600px] flex-col gap-10 px-4 py-14 sm:px-8 sm:py-20">
      <Panel title="Lamp">
        <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
          <Knob store={store} />
          <div className="flex w-full flex-1 flex-col gap-6">
            <Slider store={store} control="height" label="Height" readout={percent} />
            <Slider store={store} control="intensity" label="Intensity" readout={percent} />
            <Switch store={store} control="follow" label="Follow pointer" />
          </div>
        </div>
      </Panel>
      <Panel title="Presets">{(headingId) => <PresetKeys store={store} labelledBy={headingId} />}</Panel>
      <Panel title="Surface">
        <div className="flex flex-col gap-6">
          <Switch store={store} control="shadows" label="Shadows" />
          <Switch store={store} control="occlusion" label="Occlusion" />
          <Switch store={store} control="gloss" label="Gloss" />
          <Slider store={store} control="depth" label="Depth" readout={percent} />
        </div>
      </Panel>
    </div>
  );
}
