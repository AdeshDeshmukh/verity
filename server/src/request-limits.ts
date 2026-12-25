// A verification repeats the plan for each revision and adds two sets of observations.
export const reportBytes = 256 * 1024;
export const verificationBytes = 4 * reportBytes;

export function sizeMessage(limit: number) {
  return 'The JSON body exceeds ' + limit / 1024 + ' KiB. Shorten the evidence and try again.';
}
