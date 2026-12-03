import type { ReactNode } from 'react';
import type { PlayerId, Settings } from '../engine';

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2>{title}</h2>
          <button className="btn" onClick={onClose}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function SettingsForm({ settings, onChange }: { settings: Settings; onChange: (s: Partial<Settings>) => void }) {
  return (
    <div className="settings">
      <label>
        <input
          type="checkbox"
          checked={settings.friendlyFire}
          onChange={(e) => onChange({ friendlyFire: e.target.checked })}
        />{' '}
        Урон по своим: площадные эффекты задевают свои фигуры
      </label>
      <label>
        <input
          type="checkbox"
          checked={settings.mirrorNodes}
          onChange={(e) => onChange({ mirrorNodes: e.target.checked })}
        />{' '}
        Зеркальная раскладка узлов (нижняя половина повторяет верхнюю)
      </label>
      <label>
        Стартовая мана в каждой стихии:{' '}
        <input
          type="number"
          min={0}
          max={20}
          value={settings.startMana}
          onChange={(e) => onChange({ startMana: Math.max(0, Number(e.target.value) || 0) })}
          style={{ width: 60 }}
        />
      </label>
      <label>
        Первым ходит:{' '}
        <select
          value={settings.firstPlayer}
          onChange={(e) => onChange({ firstPlayer: Number(e.target.value) as PlayerId })}
        >
          <option value={0}>Синий</option>
          <option value={1}>Красный</option>
        </select>
      </label>
      <p className="hint">Настройки можно менять только во время расстановки. «Новая партия» сохраняет их.</p>
    </div>
  );
}
