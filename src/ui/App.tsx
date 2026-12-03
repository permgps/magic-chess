import { BOARD_SIZE } from '../engine';

export function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 640, margin: '48px auto', padding: '0 16px' }}>
      <h1>Магические шахматы</h1>
      <p>Прототип в разработке. Поле {BOARD_SIZE}×{BOARD_SIZE}, 8 стихий, 64 фигуры.</p>
      <p>Скоро здесь появится первая играбельная версия.</p>
    </main>
  );
}
