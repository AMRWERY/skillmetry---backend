import bcrypt from "bcryptjs";

const COST = 10;
// Compared against when there is no account, so an unknown email takes as long as a wrong password.
const dummy = bcrypt.hashSync("no-such-account", COST);

export const hashPassword = (plain: string) => bcrypt.hash(plain, COST);

export const verifyPassword = async (plain: string, hash: string | undefined) => {
  const ok = await bcrypt.compare(plain, hash ?? dummy);
  // bcrypt ignores everything after 72 bytes, so a longer input must never match.
  return ok && hash !== undefined && !bcrypt.truncates(plain);
};
