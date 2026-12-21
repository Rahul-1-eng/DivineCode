import { Prisma } from '@prisma/client';

// A replacement profile must start with its own verification and statistics.
export function changedHandle(handle:string) {
  return {
    handle, status:'PENDING' as const, verifiedAt:null, externalUserId:null,
    rating:null, maxRating:null, lastSyncAt:null, rawProfile:Prisma.DbNull
  };
}
