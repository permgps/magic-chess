/**
 * Словарь терминов для лога: названия фигур, магии, чар, черт стихий и состояний.
 * LogText превращает строку лога в текст, где такие слова подчёркнуты; наведение или клик показывает описание.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  ABILITIES,
  ELEMENT_INFO,
  ELEMENTS,
  KING_SPELL_CAP,
  PIECE_DEFS,
  PLAIN_DEFS,
  SPELLS,
  STONE_DEF,
  TRAITS,
  spellCostLabel,
  type AbilityId,
  type PieceDef,
} from '../engine';
import { attackText, MAGIC_NOTE, moveText } from './format';

interface Term {
  /** Фрагмент регулярного выражения (без флага i: регистр важен). */
  pattern: string;
  card: () => ReactNode;
  /** Словоформа механики (а не точное название): проверяется после всех названий. */
  stem?: boolean;
}

const typeName = (def: PieceDef) => PLAIN_DEFS.find((d) => d.type === def.type)?.name ?? '';
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function PieceCard({ def }: { def: PieceDef }) {
  const el = def.element;
  return (
    <>
      <b>
        {el ? `${ELEMENT_INFO[el].icon} ` : ''}
        {def.name}
      </b>
      {def.type !== 'S' && (
        <div className="hint">
          {typeName(def)}
          {el ? ` · ${ELEMENT_INFO[el].name}` : ' · без стихии'} · Атк {def.atk} · HP {def.hp}
          {def.armor > 0 ? ` · броня ${def.armor}` : ''}
        </div>
      )}
      {def.type === 'S' ? (
        <div>Препятствие: не ходит и не атакует, его можно разбить атакой.</div>
      ) : (
        <div>
          Ход: {moveText(def.move)}. Атака: {attackText(def.attack)}.
        </div>
      )}
      {el && (
        <div>
          <i>{TRAITS[el].name}</i>: {TRAITS[el].text}
        </div>
      )}
      {def.text && <div>{def.text}</div>}
      {def.abilities.map((id) => (
        <div key={id}>
          ✦ <i>{ABILITIES[id].name}</i> · {ABILITIES[id].cost}
          {el ? ELEMENT_INFO[el].icon : ''}: {ABILITIES[id].text}
        </div>
      ))}
    </>
  );
}

function AbilityCard({ id }: { id: AbilityId }) {
  const a = ABILITIES[id];
  const owners = PIECE_DEFS.filter((d) => d.abilities.includes(id));
  const el = owners[0]?.element;
  return (
    <>
      <b>
        ✦ {a.name} · {a.cost}
        {el ? ELEMENT_INFO[el].icon : ''}
      </b>
      <div className="hint">Магия фигуры: {owners.map((d) => d.name).join(', ')}</div>
      <div>{a.text}</div>
      <div className="hint">
        {MAGIC_NOTE} По королю одно применение наносит не больше 2 урона (по умолчанию, меняется в настройках).
      </div>
    </>
  );
}

/** Состояния и механики: слова из лога в разных падежах. */
const MECHANICS: [string, string, string][] = [
  ['[Бб]рон[яюеи]', 'Броня', 'Каждый удар оружием (атака, ответный удар) слабее на значение брони. Магию фигур и чары броня не останавливает.'],
  ['[Щщ]ит(?:ом|а|у)?', 'Щит', 'Целиком поглощает следующий урон по фигуре, после чего исчезает.'],
  ['мираж(?:ом|ами|а|и)?', 'Мираж', 'Следующая атака, магия или ответный удар врага по фигуре промахивается. Миражей может быть несколько — по одному промаху на каждый.'],
  ['[Сс]тазис(?:е|а)?', 'Стазис', 'Фигура не действует и не получает урона.'],
  ['ослеплён(?:а)?', 'Ослепление', 'Фигура не может атаковать (магию применять может).'],
  ['проклят(?:а|ие)?', 'Проклятие', 'Штраф к атаке фигуры.'],
  ['задержка', 'Задержка', 'Фигура не может перемещаться в свой следующий ход (атаковать может).'],
  ['отражени[ея]', 'Отражение', 'Атаковавший такую фигуру получает 1 урон (у некоторых фигур — только при атаке вплотную).'],
];

function buildTerms(): Term[] {
  const terms: Term[] = [];
  for (const sp of Object.values(SPELLS)) {
    terms.push({
      pattern: escape(sp.name),
      card: () => (
        <>
          <b>
            Чары мага: {sp.name} · {spellCostLabel(sp)}
          </b>
          <div>{sp.text}</div>
          <div className="hint">
            Чары заменяют действие хода. Королю одни чары наносят не больше {KING_SPELL_CAP} урона.
          </div>
        </>
      ),
    });
  }
  for (const id of Object.keys(ABILITIES) as AbilityId[]) {
    terms.push({ pattern: escape(ABILITIES[id].name), card: () => <AbilityCard id={id} /> });
  }
  for (const def of [...PIECE_DEFS, ...PLAIN_DEFS, STONE_DEF]) {
    terms.push({ pattern: escape(def.name), card: () => <PieceCard def={def} /> });
  }
  for (const e of ELEMENTS) {
    const t = TRAITS[e];
    if (terms.some((x) => x.pattern === escape(t.name))) continue; // «Камень» — это фигура-препятствие
    terms.push({
      pattern: escape(t.name),
      card: () => (
        <>
          <b>
            {ELEMENT_INFO[e].icon} Черта стихии «{t.name}»
          </b>
          <div>{t.text}</div>
          <div className="hint">Есть у всех фигур стихии {ELEMENT_INFO[e].name}.</div>
        </>
      ),
    });
  }
  for (const [pattern, name, text] of MECHANICS) {
    terms.push({
      pattern,
      stem: true,
      card: () => (
        <>
          <b>{name}</b>
          <div>{text}</div>
        </>
      ),
    });
  }
  return terms;
}

let cache: { terms: Term[]; re: RegExp } | null = null;
function dictionary() {
  if (!cache) {
    const terms = buildTerms();
    // Длинные названия первыми, чтобы «Огненный дождь» не разбился на части; границы — не буквы.
    const weight = (t: Term) => (t.stem ? 0 : 1000 + t.pattern.length); // точные названия раньше словоформ
    const order = terms.map((_, i) => i).sort((a, b) => weight(terms[b]) - weight(terms[a]));
    const body = order.map((i) => `(${terms[i].pattern})`).join('|');
    cache = { terms: order.map((i) => terms[i]), re: new RegExp(`(?<![А-Яа-яЁёA-Za-z])(?:${body})(?![А-Яа-яЁёA-Za-z])`, 'gu') };
  }
  return cache;
}

/** Найденные в строке термины (для тестов). */
export function findTerms(text: string): string[] {
  const { re } = dictionary();
  return [...text.matchAll(re)].map((m) => m[0]);
}

export function LogText({ text }: { text: string }) {
  const { terms, re } = dictionary();
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(text.slice(last, idx));
    const group = m.slice(1).findIndex((g) => g !== undefined);
    out.push(
      <Term key={idx} card={terms[group].card}>
        {m[0]}
      </Term>,
    );
    last = idx + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

/** Слово с описанием: наведение показывает карточку, клик закрепляет её (на телефоне — открывает). */
function Term({ card, children }: { card: () => ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const open = hover || pinned;

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    if (!ref.current || !pop.current) return;
    const r = ref.current.getBoundingClientRect();
    const p = pop.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, window.innerWidth - p.width - 8));
    const above = r.top - p.height - 6;
    setPos({ left, top: above >= 8 ? above : r.bottom + 6 });
  }, [open]);

  useEffect(() => {
    if (!pinned) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return;
      if (e.target instanceof Node && (ref.current?.contains(e.target) || pop.current?.contains(e.target))) return;
      setPinned(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [pinned]);

  return (
    <>
      <span
        ref={ref}
        className={`term ${pinned ? 'on' : ''}`}
        tabIndex={0}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onClick={() => setPinned((v) => !v)}
        onKeyDown={(e) => e.key === 'Enter' && setPinned((v) => !v)}
      >
        {children}
      </span>
      {open &&
        createPortal(
          <div
            ref={pop}
            className="term-pop"
            style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0, visibility: 'hidden' }}
          >
            {card()}
          </div>,
          document.body,
        )}
    </>
  );
}
