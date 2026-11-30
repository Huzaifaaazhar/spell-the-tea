import { useEffect, useState } from 'react';
import { EnemyManager } from './EnemyManager';
import { Enemy } from './Enemy';
import { useRegion } from '../regions/regions';

/** Renders the enemies of the current region; re-renders only on spawn/remove. */
export function EnemyLayer() {
  const region = useRegion((s) => s.current);
  const [ids, setIds] = useState<string[]>(() => EnemyManager.list(region).map((e) => e.id));
  useEffect(() => {
    const sync = () => setIds(EnemyManager.list(useRegion.getState().current).map((e) => e.id));
    sync();
    return EnemyManager.onChange(sync);
  }, [region]);
  return (
    <>
      {ids.map((id) => (EnemyManager.get(id) ? <Enemy key={id} id={id} /> : null))}
    </>
  );
}
