import type { Prisma } from '@/generated/prisma/client'

type Transaction = Prisma.TransactionClient

export async function revokeShare(transaction: Transaction, shareId: string) {
  const share = await transaction.shareLink.findUnique({
    where: { id: shareId },
    select: { id: true, state: true, content: { select: { deletedAt: true } } }
  })
  if (!share) return false
  if (share.state === 'REVOKED' || share.state === 'DESTROYED') return true
  if (share.content.deletedAt) return true

  const [clock] = await transaction.$queryRaw<Array<{ now: Date }>>`
    SELECT CURRENT_TIMESTAMP AS now
  `
  const changed = await transaction.shareLink.updateMany({
    where: { id: share.id, state: 'ACTIVE' },
    data: { state: 'REVOKED', revokedAt: clock.now }
  })
  await transaction.accessSession.updateMany({
    where: { shareId: share.id, revokedAt: null },
    data: { revokedAt: clock.now }
  })
  if (changed.count > 0) {
    await transaction.accessEvent.create({
      data: { shareId: share.id, type: 'REVOKED', createdAt: clock.now }
    })
  }
  return true
}

export async function requestNoteDeletion(
  transaction: Transaction,
  shareId: string
) {
  const initialShare = await transaction.shareLink.findUnique({
    where: { id: shareId },
    select: {
      id: true,
      contentId: true,
      content: {
        select: { kind: true, deletedAt: true, purgedAt: true }
      }
    }
  })
  if (!initialShare || initialShare.content.kind !== 'NOTE') return false

  const [lockedContent] = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "Content"
    WHERE "id" = ${initialShare.contentId}
    FOR UPDATE
  `
  if (!lockedContent) return false

  const content = await transaction.content.findUnique({
    where: { id: initialShare.contentId },
    select: { id: true, deletedAt: true, purgedAt: true }
  })
  if (!content) return false
  if (content.deletedAt || content.purgedAt) return true

  const [clock] = await transaction.$queryRaw<Array<{ now: Date }>>`
    SELECT CURRENT_TIMESTAMP AS now
  `
  await transaction.content.update({
    where: { id: content.id },
    data: { deletedAt: clock.now }
  })

  const shares = await transaction.shareLink.findMany({
    where: { contentId: content.id },
    select: { id: true, state: true }
  })
  const shareIds = shares.map((share) => share.id)
  const activeShareIds = shares
    .filter((share) => share.state === 'ACTIVE')
    .map((share) => share.id)

  if (activeShareIds.length > 0) {
    await transaction.shareLink.updateMany({
      where: { id: { in: activeShareIds }, state: 'ACTIVE' },
      data: { state: 'REVOKED', revokedAt: clock.now }
    })
    await transaction.accessEvent.createMany({
      data: activeShareIds.map((id) => ({
        shareId: id,
        type: 'REVOKED',
        createdAt: clock.now
      }))
    })
  }
  await transaction.accessSession.updateMany({
    where: { shareId: { in: shareIds }, revokedAt: null },
    data: { revokedAt: clock.now }
  })
  await transaction.accessEvent.create({
    data: {
      shareId,
      type: 'DELETION_REQUESTED',
      createdAt: clock.now
    }
  })
  return true
}
