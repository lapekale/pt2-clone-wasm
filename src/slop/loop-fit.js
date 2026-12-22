/* ProTracker PAL period-based loop and sampler calculations. */
(function (root) {
'use strict';
const PERIODS=[[856, 808, 762, 720, 678, 640, 604, 570, 538, 508, 480, 453, 428, 404, 381, 360, 339, 320, 302, 285, 269, 254, 240, 226, 214, 202, 190, 180, 170, 160, 151, 143, 135, 127, 120, 113, 0], [850, 802, 757, 715, 674, 637, 601, 567, 535, 505, 477, 450, 425, 401, 379, 357, 337, 318, 300, 284, 268, 253, 239, 225, 213, 201, 189, 179, 169, 159, 150, 142, 134, 126, 119, 113, 0], [844, 796, 752, 709, 670, 632, 597, 563, 532, 502, 474, 447, 422, 398, 376, 355, 335, 316, 298, 282, 266, 251, 237, 224, 211, 199, 188, 177, 167, 158, 149, 141, 133, 125, 118, 112, 0], [838, 791, 746, 704, 665, 628, 592, 559, 528, 498, 470, 444, 419, 395, 373, 352, 332, 314, 296, 280, 264, 249, 235, 222, 209, 198, 187, 176, 166, 157, 148, 140, 132, 125, 118, 111, 0], [832, 785, 741, 699, 660, 623, 588, 555, 524, 495, 467, 441, 416, 392, 370, 350, 330, 312, 294, 278, 262, 247, 233, 220, 208, 196, 185, 175, 165, 156, 147, 139, 131, 124, 117, 110, 0], [826, 779, 736, 694, 655, 619, 584, 551, 520, 491, 463, 437, 413, 390, 368, 347, 328, 309, 292, 276, 260, 245, 232, 219, 206, 195, 184, 174, 164, 155, 146, 138, 130, 123, 116, 109, 0], [820, 774, 730, 689, 651, 614, 580, 547, 516, 487, 460, 434, 410, 387, 365, 345, 325, 307, 290, 274, 258, 244, 230, 217, 205, 193, 183, 172, 163, 154, 145, 137, 129, 122, 115, 109, 0], [814, 768, 725, 684, 646, 610, 575, 543, 513, 484, 457, 431, 407, 384, 363, 342, 323, 305, 288, 272, 256, 242, 228, 216, 204, 192, 181, 171, 161, 152, 144, 136, 128, 121, 114, 108, 0], [907, 856, 808, 762, 720, 678, 640, 604, 570, 538, 508, 480, 453, 428, 404, 381, 360, 339, 320, 302, 285, 269, 254, 240, 226, 214, 202, 190, 180, 170, 160, 151, 143, 135, 127, 120, 0], [900, 850, 802, 757, 715, 675, 636, 601, 567, 535, 505, 477, 450, 425, 401, 379, 357, 337, 318, 300, 284, 268, 253, 238, 225, 212, 200, 189, 179, 169, 159, 150, 142, 134, 126, 119, 0], [894, 844, 796, 752, 709, 670, 632, 597, 563, 532, 502, 474, 447, 422, 398, 376, 355, 335, 316, 298, 282, 266, 251, 237, 223, 211, 199, 188, 177, 167, 158, 149, 141, 133, 125, 118, 0], [887, 838, 791, 746, 704, 665, 628, 592, 559, 528, 498, 470, 444, 419, 395, 373, 352, 332, 314, 296, 280, 264, 249, 235, 222, 209, 198, 187, 176, 166, 157, 148, 140, 132, 125, 118, 0], [881, 832, 785, 741, 699, 660, 623, 588, 555, 524, 494, 467, 441, 416, 392, 370, 350, 330, 312, 294, 278, 262, 247, 233, 220, 208, 196, 185, 175, 165, 156, 147, 139, 131, 123, 117, 0], [875, 826, 779, 736, 694, 655, 619, 584, 551, 520, 491, 463, 437, 413, 390, 368, 347, 328, 309, 292, 276, 260, 245, 232, 219, 206, 195, 184, 174, 164, 155, 146, 138, 130, 123, 116, 0], [868, 820, 774, 730, 689, 651, 614, 580, 547, 516, 487, 460, 434, 410, 387, 365, 345, 325, 307, 290, 274, 258, 244, 230, 217, 205, 193, 183, 172, 163, 154, 145, 137, 129, 122, 115, 0], [862, 814, 768, 725, 684, 646, 610, 575, 543, 513, 484, 457, 431, 407, 384, 363, 342, 323, 305, 288, 272, 256, 242, 228, 216, 203, 192, 181, 171, 161, 152, 144, 136, 128, 121, 114, 0]];
const FT=[0,1,2,3,4,5,6,7,-8,-7,-6,-5,-4,-3,-2,-1];
const NAMES=['C-','C♯','D-','D♯','E-','F-','F♯','G-','G♯','A-','A♯','B-'];
const CLOCK=28375160/8;
const noteName=n=>NAMES[n%12]+(1+Math.floor(n/12));
function validLength(length) { return Number.isSafeInteger(length) && length>=2 && length<=131070 && length%2===0; }
function fit(length,bpm,speed,bars) {
  if (!validLength(length) || !Number.isInteger(bpm) || bpm<32 || bpm>255 || !Number.isInteger(speed) || speed<1 || speed>31 || ![1,2,4].includes(bars)) throw new Error('Enter an even sample length from 2 to 131,070 bytes, BPM 32–255 and speed 1–31.');
  const tick=(Math.floor(1773447/bpm)+1)/(28375160/40);
  const target=bars*16*speed*tick;
  let best=null;
  for (let s=0;s<16;s++) for (let n=0;n<36;n++) {
    const period=PERIODS[s][n], duration=length*period/CLOCK, error=duration-target;
    if (!best || Math.abs(error)<Math.abs(best.error)) best={note:n,finetune:FT[s],period,duration,error};
  }
  const slices=[];
  for(let i=1;i<16;i++) { const offset=Math.round(i*length/16/256); slices.push(offset>255 ? null : offset); }
  return {...best,target,referenceBytes:Math.round(target*CLOCK/PERIODS[0][12]), slices};
}
function resample(length,from,finetune,tuning,maxLength) {
  const s=FT.indexOf(finetune);
  if (!validLength(length) || !Number.isInteger(from) || from<0 || from>=36 || !Number.isInteger(tuning) || tuning<0 || tuning>=36 || s<0 || ![65534,131070].includes(maxLength)) throw new Error('Enter an even sample length from 2 to 131,070 bytes and select valid notes.');
  const fromPeriod=PERIODS[s][from], tuningPeriod=PERIODS[0][tuning];
  const raw=Math.floor(length*fromPeriod/tuningPeriod), even=raw-(raw%2);
  return {fromPeriod,tuningPeriod,raw,even,length:Math.min(even,maxLength),truncated:even>maxLength,unchanged:raw===length};
}
function sampleTiming(length,note,finetune,speed,bars) {
  const s=FT.indexOf(finetune);
  if (!validLength(length) || !Number.isInteger(note) || note<0 || note>=36 || s<0 || !Number.isInteger(speed) || speed<1 || speed>31 || !Number.isInteger(bars) || bars<1 || bars>16) throw new Error('Enter an even length from 2 to 131,070 bytes, speed 1–31 and 1–16 bars.');
  const period=PERIODS[s][note], rate=CLOCK/period, duration=length/rate;
  const bpm=bars*16*speed*2.5/duration;
  const slices=Array.from({length:16},(_,i)=>{
    if (i===0) return {index:i,byte:0,command:null};
    const step=Math.round(i*length/(16*256));
    return {index:i,byte:step*256,command:step>0 && step<=255 && step*256<length ? '9'+step.toString(16).toUpperCase().padStart(2,'0') : null};
  });
  return {period,rate,duration,bpm,slices};
}
function lengthForTempo(bpm,note,finetune,speed,bars) {
  const s=FT.indexOf(finetune);
  if (!Number.isInteger(bpm) || bpm<32 || bpm>255 || !Number.isInteger(note) || note<0 || note>=36 || s<0 || !Number.isInteger(speed) || speed<1 || speed>31 || !Number.isInteger(bars) || bars<1 || bars>16) throw new Error('Enter a whole-number BPM 32–255, speed 1–31 and 1–16 bars.');
  const tick=(Math.floor(1773447/bpm)+1)/(28375160/40);
  const length=Math.round((bars*16*speed*tick*CLOCK/PERIODS[s][note])/2)*2;
  return {length,duration:bars*16*speed*tick};
}
root.PT2LoopFit={periods:PERIODS,finetunes:FT,noteName,fit,resample,sampleTiming,lengthForTempo};
})(globalThis);
