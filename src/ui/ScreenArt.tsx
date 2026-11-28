/** Decorative sprites for the themed screens. They carry no information. */
import { ASSETS, assetUrl, type AssetKey } from '../assets';

export function Sprite({ asset, scale = 1, className }: { asset: AssetKey; scale?: number; className?: string }) {
  const { w, h } = ASSETS[asset];
  return (
    <img
      className={className ? `sprite ${className}` : 'sprite'}
      src={assetUrl(asset)}
      width={w * scale}
      height={h * scale}
      alt=""
      draggable={false}
    />
  );
}

/** Large character standing beside a screen card; size is set in screens.css. */
export function Character({ asset }: { asset: AssetKey }) {
  return <Sprite asset={asset} className="character" />;
}
