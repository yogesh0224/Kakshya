import DailyBoardPin from './DailyBoardPin'

export default function BoardPinButton({ item }) {
  if (!item.serverBacked || item.organizationId || item.ownershipScope === 'institution' ||
      item.archived || (item.operationalStatus && item.operationalStatus !== 'active')) return null
  return <DailyBoardPin item={item}/>
}
