// The only place stocks are defined. Order fixes each stock's chart colour.
export const STOCKS = [
  { symbol: 'ASML.AS', name: 'ASML', sector: 'Technology', venue: 'Amsterdam' },
  { symbol: 'ROP.SW', name: 'Roche', sector: 'Healthcare', venue: 'Zurich' },
  { symbol: 'HSBA.L', name: 'HSBC', sector: 'Banking', venue: 'London' },
  { symbol: 'SHEL.L', name: 'Shell', sector: 'Energy', venue: 'London' },
];
export const DELAY_MIN = 15; // Yahoo's delay for European exchanges
