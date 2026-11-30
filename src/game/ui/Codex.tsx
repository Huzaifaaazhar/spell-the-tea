import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useGame, type CodexTab } from '../state/gameStore';
import { useCampaign } from '../campaign/campaignStore';
import { MISSIONS, CHAPTERS } from '../campaign/missions';
import { RANK_NAMES, RANK_XP, rankOf, activeObjectives } from '../campaign/missionLogic';
import { COLLECTIBLES, isReachable, ARTEFACT_COUNT } from '../campaign/collectibles';
import { CHALLENGES, RANK_LABELS } from '../training/challenges';
import { REGION_IDS, REGION_INFO, useRegion, type RegionId } from '../regions/regions';
import { regionMap, toLocal } from './mapData';
import { playerState } from '../player/playerState';
import { PortalStore } from '../regions/portals';
import { AudioManager } from '../audio/AudioManager';
import type { MissionDef, MissionState } from '../campaign/types';

const NUM = ['', 'One', 'Two', 'Three', 'Four', 'Five'];

function fmtTime(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}

function MissionCard({ def, st, tracked, onTrack }: { def: MissionDef; st: MissionState; tracked: boolean; onTrack: () => void }) {
  const done = st.status === 'completed';
  const current = done ? [] : activeObjectives(def, st);
  return (
    <article className={`journal-mission${done ? ' done' : ''}${tracked ? ' tracked' : ''}`} data-testid={`journal-${def.id}`}>
      <header>
        <div>
          <p className="journal-kicker">{def.kind === 'side' ? 'Side mission' : `Chapter ${NUM[Math.min(5, def.chapter)]}`} · {REGION_INFO[def.location].name}</p>
          <h4>{def.title}</h4>
        </div>
        {!done && (
          <button className={`btn small ${tracked ? '' : 'quiet'}`} onClick={onTrack} aria-pressed={tracked}>
            {tracked ? 'Tracking' : 'Track'}
          </button>
        )}
      </header>
      <p className="journal-intro">{done ? def.outcome : def.intro}</p>
      {!done && (
        <ul className="journal-objectives">
          {def.objectives
            .filter((o) => o.stage <= st.stage)
            .map((o) => {
              const os = st.objectives[o.id];
              const isCurrent = current.some((c) => c.id === o.id);
              return (
                <li key={o.id} className={`${os?.done ? 'done' : isCurrent ? 'current' : ''}${o.optional ? ' optional' : ''}`}>
                  <span className="obj-box" aria-hidden="true" />
                  <span>
                    {o.text}
                    {o.count && o.count > 1 && !os?.done ? ` (${os?.progress ?? 0}/${o.count})` : ''}
                    {o.optional ? <em> optional</em> : null}
                    {isCurrent && o.hint && <small>{o.hint}</small>}
                  </span>
                </li>
              );
            })}
        </ul>
      )}
    </article>
  );
}

function Journal() {
  const data = useCampaign((s) => s.data);
  const track = useCampaign((s) => s.track);
  const ch = CHAPTERS[Math.min(5, data.chapter) - 1];
  const rank = rankOf(data.xp);
  const next = RANK_XP[rank + 1];
  const active = MISSIONS.filter((m) => data.missions[m.id]?.status === 'active');
  const completed = MISSIONS.filter((m) => data.missions[m.id]?.status === 'completed').reverse();
  return (
    <div className="journal">
      <section className="journal-chapter">
        <p className="journal-kicker">{data.chapter > 5 ? 'Epilogue' : `Chapter ${NUM[data.chapter]}`}</p>
        <h3>{data.chapter > 5 ? 'The worlds are quiet' : ch.title}</h3>
        <p className="journal-epigraph">{data.chapter > 5 ? 'Every sphere is back where it belongs.' : ch.epigraph}</p>
        <div className="rank">
          <span>
            {RANK_NAMES[rank]} · {data.xp} XP
          </span>
          <div className="rank-bar">
            <i style={{ width: `${next ? ((data.xp - RANK_XP[rank]) / (next - RANK_XP[rank])) * 100 : 100}%` }} />
          </div>
          <small>{next ? `${next - data.xp} XP to ${RANK_NAMES[rank + 1]}` : 'Highest rank'}</small>
        </div>
        <dl className="journal-stats">
          <dt>Missions</dt>
          <dd>{completed.length} completed</dd>
          <dt>Artefacts</dt>
          <dd>
            {data.collected.filter((id) => COLLECTIBLES.find((c) => c.id === id)?.kind === 'artefact').length} / {ARTEFACT_COUNT}
          </dd>
          <dt>Played</dt>
          <dd>{fmtTime(playerState.playTime)}</dd>
        </dl>
      </section>
      <section className="journal-list">
        <h5>In progress</h5>
        {active.length === 0 && <p className="muted">Nothing pressing. Explore, train, look for secrets.</p>}
        {active.map((m) => (
          <MissionCard key={m.id} def={m} st={data.missions[m.id]} tracked={data.tracked === m.id} onTrack={() => track(m.id)} />
        ))}
        {completed.length > 0 && <h5>Completed</h5>}
        {completed.map((m) => (
          <MissionCard key={m.id} def={m} st={data.missions[m.id]} tracked={false} onTrack={() => {}} />
        ))}
      </section>
    </div>
  );
}

function MapView() {
  const data = useCampaign((s) => s.data);
  const current = useRegion((s) => s.current);
  const free = useCampaign((s) => s.freePlay);
  const known = REGION_IDS.filter((r) => r === 'sanctum' || r === current || free || data.unlockedRegions.includes(r));
  const [region, setRegion] = useState<RegionId>(current);
  const m = regionMap(region, { archive: data.flags.includes('archive-open') });
  const b = m.bounds;
  const w = b.x1 - b.x0;
  const d = b.z1 - b.z0;
  const unit = Math.max(w, d) / 100;
  const tracked = data.tracked ? MISSIONS.find((x) => x.id === data.tracked) : null;
  const markers = tracked && data.missions[tracked.id] ? activeObjectives(tracked, data.missions[tracked.id]).filter((o) => o.marker && o.marker.region === region) : [];
  const me = region === current ? toLocal(region, playerState.position.x, playerState.position.z) : null;
  const portals = PortalStore.all().filter((p) => p.region === region);
  return (
    <div className="map">
      <nav className="map-regions" aria-label="Regions">
        {known.map((r) => (
          <button key={r} className={r === region ? 'on' : ''} onClick={() => setRegion(r)}>
            {REGION_INFO[r].name}
          </button>
        ))}
      </nav>
      <svg className="map-svg" viewBox={`${b.x0} ${b.z0} ${w} ${d}`} preserveAspectRatio="xMidYMid meet" data-testid="map-svg">
        <defs>
          <pattern id="map-grid" width={unit * 10} height={unit * 10} patternUnits="userSpaceOnUse">
            <path d={`M ${unit * 10} 0 L 0 0 0 ${unit * 10}`} fill="none" stroke="rgba(216,180,106,0.08)" strokeWidth={unit * 0.15} />
          </pattern>
        </defs>
        <rect x={b.x0} y={b.z0} width={w} height={d} fill="url(#map-grid)" />
        {m.shapes.map((s, i) =>
          s.kind === 'rect' ? <rect key={i} className={`m-${s.cls.replace(' ', ' m-')}`} x={s.x} y={s.z} width={s.w} height={s.d} strokeWidth={unit * 0.25} /> : <circle key={i} className={`m-${s.cls.replace(' ', ' m-')}`} cx={s.x} cy={s.z} r={s.r} strokeWidth={unit * 0.25} />,
        )}
        {m.labels.map((l, i) => (
          <text key={i} x={l.x} y={l.z} fontSize={unit * 2.6 * (l.size ?? 1)} textAnchor="middle" className="m-label">
            {l.text}
          </text>
        ))}
        {portals.map((p) => {
          const lp = toLocal(region, p.center.x, p.center.z);
          return <circle key={p.id} cx={lp.x} cy={lp.z} r={unit * 1.4} className="m-portal" strokeWidth={unit * 0.4} />;
        })}
        {markers.map((o) => {
          const lp = toLocal(region, o.marker!.position[0], o.marker!.position[2]);
          return (
            <g key={o.id} transform={`translate(${lp.x} ${lp.z})`}>
              <circle r={unit * 1.6} className="m-objective" />
              <circle r={unit * 3.2} className="m-objective-ring" strokeWidth={unit * 0.3} />
            </g>
          );
        })}
        {me && (
          <g transform={`translate(${me.x} ${me.z}) rotate(${(-playerState.yaw * 180) / Math.PI + 180})`}>
            <path d={`M 0 ${-unit * 2.4} L ${unit * 1.6} ${unit * 1.6} L 0 ${unit * 0.6} L ${-unit * 1.6} ${unit * 1.6} Z`} className="m-player" />
          </g>
        )}
      </svg>
      <p className="map-legend">
        <span className="lg-player" /> You <span className="lg-objective" /> Objective <span className="lg-portal" /> Portal
      </p>
    </div>
  );
}

function Relics() {
  const data = useCampaign((s) => s.data);
  const [sel, setSel] = useState<string | null>(null);
  const selected = COLLECTIBLES.find((c) => c.id === sel);
  return (
    <div className="relics">
      <div className="relic-grid">
        {COLLECTIBLES.map((c) => {
          const have = data.collected.includes(c.id);
          return (
            <button key={c.id} className={`relic-tile kind-${c.kind}${have ? ' have' : ''}${sel === c.id ? ' sel' : ''}`} onClick={() => setSel(c.id)} aria-label={have ? c.name : 'Undiscovered'}>
              <span className="relic-glyph" aria-hidden="true" />
              <span className="relic-name">{have ? c.name : '?'}</span>
              <small>{REGION_INFO[c.region].name}</small>
            </button>
          );
        })}
      </div>
      <aside className="relic-detail">
        {selected ? (
          data.collected.includes(selected.id) ? (
            <>
              <p className="journal-kicker">{selected.kind === 'journal' ? 'Journal page' : selected.kind === 'shard' ? 'Concord shard' : 'Artefact'}</p>
              <h4>{selected.name}</h4>
              <p>{selected.text}</p>
            </>
          ) : (
            <>
              <p className="journal-kicker">Undiscovered · {REGION_INFO[selected.region].name}</p>
              <h4>Something waits to be found</h4>
              <p>{selected.gate.kind === 'flag' || selected.gate.kind === 'astral' ? selected.gate.hint : isReachable(selected, data) ? 'It can be reached now. Keep your eyes open.' : 'Its time in the story has not come yet.'}</p>
            </>
          )
        ) : (
          <p className="muted">Choose an entry. Some secrets need spells you have not learned yet; come back when you have.</p>
        )}
        <h5>Trials of the training hall</h5>
        <ul className="trial-records">
          {CHALLENGES.map((c) => {
            const r = data.training[c.id];
            return (
              <li key={c.id}>
                <span className={`medal r${r?.rank ?? 0}`} />
                <span>{c.title}</span>
                <small>{r ? `${RANK_LABELS[r.rank]} · best ${r.best} ${c.unit}` : 'Not attempted'}</small>
              </li>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}

/** The codex: mission journal, map and collection, each in its own style. */
export function Codex({ onClose }: { onClose: () => void }) {
  const tab = useGame((s) => s.codexTab);
  const setTab = (t: CodexTab) => {
    AudioManager.ui('page');
    useGame.setState({ codexTab: t });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  const tabs = useMemo(
    () => [
      { id: 'journal' as const, label: 'Journal', key: 'J' },
      { id: 'map' as const, label: 'Map', key: 'M' },
      { id: 'relics' as const, label: 'Collection', key: '' },
    ],
    [],
  );
  return (
    <motion.div className="panel-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} data-testid="codex">
      <motion.section className={`codex codex-${tab}`} role="dialog" aria-modal="true" aria-label="Codex" initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 10, opacity: 0 }} transition={{ duration: 0.25 }}>
        <header className="codex-head">
          <nav className="codex-tabs" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)} data-testid={`codex-tab-${t.id}`}>
                {t.label}
                {t.key && <kbd>{t.key}</kbd>}
              </button>
            ))}
          </nav>
          <button className="btn quiet small" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="codex-body">
          {tab === 'journal' && <Journal />}
          {tab === 'map' && <MapView />}
          {tab === 'relics' && <Relics />}
        </div>
      </motion.section>
    </motion.div>
  );
}
