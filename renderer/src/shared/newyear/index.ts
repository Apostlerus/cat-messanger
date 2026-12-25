// Новогоднее оформление, общее для окна и для телефона: когда оно идёт, его цвета и рисунки. Как рисунки стоят на
// экране и как движутся, решают сами окно и телефон (features/new-year)
export { checkNewYear, followNewYear, newYear, saveNewYear, watchNewYear, type NewYear } from './season'
export { useNewYear } from './useNewYear'
export { BURST_MS, RISE_MS, SHOTS, SHOW_MS, showTime, startShow, type Shot } from './show'
export { LOOKS, type Look } from './palette'
export { HAT_SIZE, PEEK_OVER, PEEK_SIZE, peekingManul, santaHat } from './manul'
export { patternPath, patternTile, STROKE, TILE } from './pattern'
export { burstPicture, BURSTS, DRIFT, driftTile, flakes, GARLAND, garlandTile, GLOW_HEIGHT, GLOW_ROUND, glowTile, ROCKET, rocketPicture, SNOW, snowTile, SWAY, TURNS, type SnowLayer } from './winter'
export { svgAddress } from './svg'
