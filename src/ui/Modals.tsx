import type { ReactNode } from 'react';
import type { NodeLayout, PlayerId, Settings } from '../engine';
import { ART } from './art';
import { MAGIC_NOTE } from './format';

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

const NODE_LAYOUTS: { id: NodeLayout; label: string }[] = [
  { id: 'center', label: 'только в рядах 3–6 — тянут фигуры вперёд' },
  { id: 'tiered', label: 'везде; в рядах 3–6 дают +2 маны, в своих рядах +1' },
  { id: 'all', label: 'везде, каждый даёт +1 маны (старые правила)' },
];

export function SettingsForm({ settings, onChange }: { settings: Settings; onChange: (s: Partial<Settings>) => void }) {
  return (
    <div className="settings">
      <h3>Противник</h3>
      <label>
        <input type="checkbox" checked={settings.vsAi} onChange={(e) => onChange({ vsAi: e.target.checked })} /> Играть
        против компьютера
      </label>
      <label>
        Компьютер играет за:{' '}
        <select
          value={settings.aiPlayer}
          onChange={(e) => onChange({ aiPlayer: Number(e.target.value) as PlayerId })}
          disabled={!settings.vsAi}
        >
          <option value={1}>Красных (вы — синие, ходите первыми)</option>
          <option value={0}>Синих</option>
        </select>
      </label>
      <label>
        Сила (на сколько действий вперёд считает):{' '}
        <select
          value={settings.aiDepth}
          onChange={(e) => onChange({ aiDepth: Number(e.target.value) })}
          disabled={!settings.vsAi}
        >
          <option value={1}>1 — новичок, мгновенно</option>
          <option value={2}>2 — слабый, мгновенно</option>
          <option value={3}>3 — средний, ≈0,1 с</option>
          <option value={4}>4 — сильный, ≈0,5–1 с (по умолчанию)</option>
        </select>
      </label>
      <p className="hint">
        Компьютер перебирает все свои и ваши ответные действия на выбранную глубину и выбирает случайно один из лучших
        вариантов. Если не успевает за 3 с, берёт результат меньшей глубины. Этот блок можно менять и во время боя.
      </p>
      <h3>Правила партии</h3>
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
        Узлы стихий:{' '}
        <select
          value={settings.nodeLayout}
          onChange={(e) => onChange({ nodeLayout: e.target.value as NodeLayout })}
        >
          {NODE_LAYOUTS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={settings.kingIncome}
          onChange={(e) => onChange({ kingIncome: e.target.checked })}
        />{' '}
        Король каждый ход даёт +1 ману своей стихии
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
        Магия фигур по королю:{' '}
        <select value={settings.kingMagicCap} onChange={(e) => onChange({ kingMagicCap: Number(e.target.value) })}>
          <option value={1}>не больше 1 урона за применение</option>
          <option value={2}>не больше 2 (по умолчанию)</option>
          <option value={3}>не больше 3</option>
          <option value={0}>без ограничения</option>
        </select>
      </label>
      <label>
        Чары мага в колоде:{' '}
        <select value={settings.spellDeck} onChange={(e) => onChange({ spellDeck: Number(e.target.value) })}>
          <option value={0}>0 — без чар</option>
          <option value={2}>2</option>
          <option value={3}>3 (по умолчанию)</option>
          <option value={4}>4</option>
        </select>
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

export function HelpContent() {
  return (
    <div className="help">
      <p>
        Пошаговая дуэль на поле 8×8. Фигуры — шахматные типы восьми стихий магии. <b>Цель — убить короля соперника.</b>
      </p>
      <h3>Расстановка</h3>
      <ul>
        <li>Синий ставит фигуры в ряды 1–2, затем красный — в 7–8. Квота как в шахматах: 1 король (обязательно), до 1 ферзя, 2 ладей, 2 слонов, 2 коней, 8 пешек.</li>
        <li>Стихия выбирается для каждой фигуры. Кнопки «Случайная армия» и «Армия вкладки» ставят всё за один клик и по возможности ставят фигуры на узлы их стихии (король всегда остаётся в заднем ряду).</li>
      </ul>
      <h3>Узлы силы и мана</h3>
      <ul>
        <li>Узлы стихий лежат в средних рядах 3–6 (значок в углу и цвет клетки); в рядах расстановки их нет. Чтобы получать ману, фигуры должны выходить вперёд.</li>
        <li>В начале своего хода игрок получает +1 ману стихии за каждую свою фигуру, стоящую на узле своей стихии, и ещё +1 ману стихии своего короля. Мана копится.</li>
        <li>В настройках можно выбрать другую раскладку: узлы везде, но в рядах 3–6 они дают +2 маны (клетки с золотой рамкой и пометкой ×2), или старые правила — узлы на всех клетках по +1.</li>
        <li>В начале партии у каждого игрока по 3 маны каждой стихии (меняется в настройках).</li>
        <li>Фигура на узле своей стихии бьёт на +1 сильнее (золотое кольцо).</li>
      </ul>
      <h3>Ход</h3>
      <ul>
        <li>За ход — одно действие одной фигурой: переместиться, атаковать (фигура остаётся на месте) или применить магию за ману своей стихии.</li>
        <li>У каждой фигуры есть <b>свойство</b> (работает само) и <b>магия</b> (кнопка в карточке фигуры, стоит ману). Значок ✦ на фишке светится, когда на магию хватает маны.</li>
        <li>Чем магия лучше атаки: {MAGIC_NOTE.charAt(0).toLowerCase() + MAGIC_NOTE.slice(1)} Ещё она часто достаёт туда, куда атака не дотягивается: вбок, назад, через фигуры.</li>
        <li>По королю одно применение магии фигуры наносит не больше 2 урона (настройка «Магия фигур по королю»), чтобы короля нельзя было убить за пару заклинаний издалека.</li>
        <li><b>Чары мага</b> — заклинания самого игрока, без фигуры. Перед боем каждый выбирает колоду из 3 чар (16 на выбор, по 2 на стихию). Чары стоят 8–13 маны своей стихии и занимают ход. Урон чар пробивает броню, но по королю одни чары наносят не больше 1 урона. Колода соперника видна в панели «Чары мага».</li>
        <li>Магия дорогая (обычно 3–8 маны), но сильная: удар заклинанием часто убивает фигуру сразу. Ману стоит копить и тратить в решающий момент.</li>
        <li>Ферзь ходит до 3 клеток, ладья и слон — до 4, король — на 1, конь — буквой Г, пешка — вперёд на 1 (с исходного ряда на 2).</li>
        <li>Ладья, слон и ферзь атакуют по своим линиям — первую встреченную фигуру в пределах длины хода. Король бьёт 8 соседних клеток, конь — клетки прыжка, пешка — 3 клетки впереди.</li>
        <li>Цель не отвечает на атаку, если у неё нет «Ответного удара» (черта Света).</li>
      </ul>
      <h3>Черты стихий</h3>
      <ul>
        <li>🔥 Пламя: Атк +1, HP −1. 💧 Живая вода: +1 HP в начале хода. 🌪️ Полёт: ходит над фигурами, HP −1.</li>
        <li>⛰️ Камень: броня 1, HP +1, дальность −1. 💀 Жатва: убив врага, +2 HP. 🎭 Мираж: первая атака по фигуре промахивается, HP −1.</li>
        <li>⏳ Задержка: раненый враг не может ходить следующий ход. ☀️ Ответный удар.</li>
      </ul>
      <h3>Значки</h3>
      <ul>
        <li>Слева снизу у фигуры — меч и атака (с учётом бонусов; золотой фон — есть бонус), справа снизу — щит и здоровье (HP), справа сверху — стихия, над фишкой — шахматный тип, внизу ✦ — магия (светится, когда готова).</li>
        <li><b>Фигура на узле своей стихии</b> окружена светящимся золотым кольцом, а значок её стихии подсвечен золотым. Такая фигура бьёт на +1 и приносит ману каждый ход.</li>
        <li>💠 щит, ✨ мираж, 🧊 стазис, ⛓️ задержка, 🙈 ослепление, 🩸 проклятие, ⏱️ отложенный урон.</li>
        <li>В карточке фигуры зелёное «+1» рядом с атакой — бонус; наведите или нажмите на него, чтобы узнать причину.</li>
        <li>Значки стихий в таблице маны нажимаются — откроется описание стихии.</li>
      </ul>
      <h3>Против компьютера</h3>
      <ul>
        <li>Кнопка «🤖 Против компьютера» включает режим: компьютер сам расставит свою армию и будет отвечать на ваши ходы. За кого он играет и насколько далеко считает — в ⚙️ настройках.</li>
        <li>«Отменить» против компьютера возвращает к вашему предыдущему ходу. Последний ход компьютера обведён оранжевой рамкой.</li>
      </ul>
      <h3>Для тестов</h3>
      <ul>
        <li>«Отменить» — шаг назад; ▲▼ в таблице маны и «Отладка HP» — ручная правка.</li>
        <li>«Сохранить» — файл с позицией; его можно загрузить и повторить ситуацию. «Лог» — текст партии для замечаний.</li>
        <li>Партия сохраняется в браузере автоматически и восстанавливается после перезагрузки страницы.</li>
      </ul>
      <h3>Рисунки</h3>
      <p className="credits">
        Рисунки фигур — иконки с{' '}
        <a href="https://game-icons.net" target="_blank" rel="noreferrer">
          game-icons.net
        </a>{' '}
        по лицензии{' '}
        <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">
          CC BY 3.0
        </a>
        . Авторы: {[...new Set(Object.values(ART).map((a) => a.author))].sort().join(', ')}.
      </p>
    </div>
  );
}
