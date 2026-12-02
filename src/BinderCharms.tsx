import { themeDerived, useTheme } from './theme';

type Charm = { x: number; y: number; width: number; height: number; pivot: number[] };
type CharmLayout = Partial<Record<'band' | 'chain' | 'motif', Charm>>;

// Images already include source rotations. These transforms are additional
// rotations around the exact Unity pivots exported by build_binder.py.
// A character without key-charm artwork has no entries in the layout, so its
// charms are simply not rendered instead of showing a placeholder shape.
export function BinderCharms() {
  const layout = useTheme().charms as unknown as CharmLayout;
  const art = (name: 'band' | 'chain' | 'motif') => {
    const item = layout[name];
    if (!item) return null;
    return <img src={themeDerived(`binder-${name}.png`)} alt="" draggable={false}
      style={{ position: 'absolute', left: item.x - item.pivot[0], top: item.y - item.pivot[1],
        width: item.width, height: item.height }} />;
  };
  const band = layout.band, chain = layout.chain, motif = layout.motif;
  if (!band && !chain) return null;
  return <div className="pet-binder-charms" aria-hidden="true">
    {band && <div className="pet-binder-band" style={{ left: band.pivot[0], top: band.pivot[1] }}>{art('band')}</div>}
    {chain && <div className="pet-binder-chain" style={{ left: chain.pivot[0], top: chain.pivot[1] }}>
      {art('chain')}
      {motif && <div className="pet-binder-motif"
        style={{ left: motif.pivot[0] - chain.pivot[0], top: motif.pivot[1] - chain.pivot[1] }}>{art('motif')}</div>}
    </div>}
  </div>;
}
