/** One coloured shape of a flag, drawn on a 30 by 20 grid. */
export type FlagShape = { points: string; fill: string }

const whole = '0,0 30,0 30,20 0,20'

/** Three equal bands, top to bottom. */
function bands(top: string, middle: string, bottom: string): FlagShape[] {
  return [
    { points: '0,0 30,0 30,6.7 0,6.7', fill: top },
    { points: '0,6.7 30,6.7 30,13.3 0,13.3', fill: middle },
    { points: '0,13.3 30,13.3 30,20 0,20', fill: bottom },
  ]
}

/** The simplified flags from the design board, by two-letter country code. */
export const flags: Record<string, FlagShape[]> = {
  ZA: [
    { points: whole, fill: '#002395' },
    { points: '0,0 30,0 30,10 0,10', fill: '#DE3831' },
    { points: '0,6 11,6 15,10 11,14 0,14', fill: '#FFFFFF' },
    { points: '0,7.5 10,7.5 13,10 10,12.5 0,12.5 0,10', fill: '#007A4D' },
    { points: '13,10 30,7.5 30,12.5', fill: '#007A4D' },
    { points: '0,3 7,10 0,17', fill: '#FFB612' },
    { points: '0,4.5 5.5,10 0,15.5', fill: '#000000' },
  ],
  BW: bands('#75AADB', '#000000', '#75AADB'),
  LS: bands('#00209F', '#FFFFFF', '#009543'),
  SZ: bands('#3E5EB9', '#B10C0C', '#3E5EB9'),
  NA: [
    { points: '0,0 30,0 0,20', fill: '#003580' },
    { points: '30,0 30,20 0,20', fill: '#009543' },
    { points: '0,17 26,0 30,0 30,3 4,20 0,20', fill: '#D21034' },
  ],
  ZW: bands('#319208', '#FFD200', '#DE2010'),
  MZ: bands('#007168', '#000000', '#FCE100'),
  GB: [
    { points: whole, fill: '#012169' },
    { points: '12,0 18,0 18,20 12,20', fill: '#FFFFFF' },
    { points: '0,7 30,7 30,13 0,13', fill: '#FFFFFF' },
    { points: '13,0 17,0 17,20 13,20', fill: '#C8102E' },
    { points: '0,8 30,8 30,12 0,12', fill: '#C8102E' },
  ],
  NG: [
    { points: '0,0 10,0 10,20 0,20', fill: '#008751' },
    { points: '10,0 20,0 20,20 10,20', fill: '#FFFFFF' },
    { points: '20,0 30,0 30,20 20,20', fill: '#008751' },
  ],
  IN: bands('#FF9933', '#FFFFFF', '#138808'),
}
