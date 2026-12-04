import {
  ABILITIES,
  getDef,
  isBlind,
  isDelayed,
  isInStasis,
  type AttackRule,
  type GameState,
  type MoveRule,
  type Piece,
  type PieceDef,
  type PieceType,
} from '../engine';

/** Чем магия лучше обычной атаки — общие правила для всех заклинаний. */
export const MAGIC_NOTE =
  'Магия пробивает броню, не вызывает ответного удара и отражения, работает при ослеплении и не подчиняется Паладину.';

/** Ограничение урона магии фигур по королю (настройка kingMagicCap). */
export function kingCapNote(cap: number): string {
  return cap > 0 ? `По королю одно применение магии наносит не больше ${cap} урона.` : 'Урон магии по королю не ограничен.';
}

export const GLYPH: Record<PieceType, string> = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟', S: '▩' };

export function moveText(rule: MoveRule): string {
  switch (rule.kind) {
    case 'line': {
      const n = rule.dirs.length;
      const how = n === 8 ? 'прямые и диагонали' : rule.dirs[0].dx !== 0 && rule.dirs[0].dy !== 0 ? 'диагонали' : 'прямые';
      if (n === 8 && rule.range === 1) return '1 клетка в любую сторону' + (rule.fly ? ', полёт над фигурами' : '');
      return `${how}, до ${rule.range}${rule.fly ? ', полёт над фигурами' : ''}`;
    }
    case 'jump':
      return 'буквой Г, прыжком';
    case 'pawn': {
      let t = rule.range === 1 ? 'вперёд 1' : `вперёд до ${rule.range}`;
      if (rule.firstRange > rule.range) t += ` (с исходного ряда до ${rule.firstRange})`;
      if (rule.diagonal) t += ', и по диагонали вперёд';
      if (rule.fly) t += ', полёт над фигурами';
      return t;
    }
    case 'none':
      return 'не ходит';
  }
}

export function attackText(rule: AttackRule): string {
  switch (rule.kind) {
    case 'line':
      return rule.range === 1 ? '8 соседних клеток' : `по линиям хода, до ${rule.range}`;
    case 'jump':
      return 'клетки прыжка';
    case 'forward':
      return rule.range === 1 ? '3 клетки впереди' : `вперёд и по диагоналям вперёд, до ${rule.range}`;
    case 'none':
      return 'не атакует';
  }
}

export function abilityLines(def: PieceDef): string[] {
  return def.abilities.map((id) => {
    const a = ABILITIES[id];
    return `${a.name} (${a.cost || 'бесплатно'}): ${a.text}`;
  });
}

/** Значки состояний на фигуре и их расшифровка. */
export function statuses(s: GameState, pc: Piece): { icon: string; text: string }[] {
  const out: { icon: string; text: string }[] = [];
  if (pc.shield) out.push({ icon: '💠', text: 'Щит: поглотит следующий удар' });
  if (pc.mirage > 0) out.push({ icon: '✨', text: `Мираж: промахов осталось ${pc.mirage}` });
  if (isInStasis(s, pc)) out.push({ icon: '🧊', text: 'Стазис: не действует и не получает урона' });
  if (isDelayed(s, pc)) out.push({ icon: '⛓️', text: 'Задержка: не может перемещаться' });
  if (isBlind(s, pc)) out.push({ icon: '🙈', text: 'Ослепление: не может атаковать' });
  if (pc.curse > 0) out.push({ icon: '🩸', text: `Проклятие: −${pc.curse} Атк` });
  const pend = s.pending.filter((p) => p.targetId === pc.id);
  if (pend.length) out.push({ icon: '⏱️', text: `Отложенный урон: ${pend.map((p) => `${p.amount} (${p.label})`).join(', ')}` });
  if (getDef(pc.defId).passive.revive && pc.revived) out.push({ icon: '🦴', text: 'Восстание уже использовано' });
  return out;
}
