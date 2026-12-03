// Фоновый поток: компьютер думает здесь, чтобы страница не зависала.
import { chooseAction, type AiResult, type GameState } from '../engine';

export interface AiRequest {
  id: number;
  state: GameState;
  depth: number;
  timeMs: number;
}
export interface AiResponse {
  id: number;
  result?: AiResult;
  error?: string;
}

const scope = self as unknown as {
  onmessage: (e: MessageEvent<AiRequest>) => void;
  postMessage: (m: AiResponse) => void;
};

scope.onmessage = (e) => {
  const { id, state, depth, timeMs } = e.data;
  try {
    scope.postMessage({ id, result: chooseAction(state, { depth, timeMs }) });
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
