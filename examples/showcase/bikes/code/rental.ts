export const DEPOSIT = 150;
export function canRent(age: number, hasCard: boolean): boolean {
  return age >= 16 && hasCard;
}
export function lateFee(minutes: number): number {
  return Math.ceil(minutes / 15) * 2;
}
