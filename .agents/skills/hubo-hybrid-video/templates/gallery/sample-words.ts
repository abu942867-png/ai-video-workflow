// DEMO ONLY. Use the project's own word_align output for production.
type WordGap = {s:number; e:number; d:number; sf:number; ef:number};
type WordToken = Omit<WordGap,"d"> & {i:number; t:string};
export const WORDS_FPS=30;
export const WORD_GAPS: WordGap[]=[];
export const WORD_TOKENS: WordToken[]=Array.from("看清细节").map((t,i)=>{
  const sf=300+i*11, ef=sf+11;
  return {t,i,sf,ef,s:sf/WORDS_FPS,e:ef/WORDS_FPS};
});
