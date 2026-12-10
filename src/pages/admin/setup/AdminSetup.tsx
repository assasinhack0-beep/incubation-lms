import { AttendanceSetup } from './AttendanceSetup'
import { PushSetup } from './PushSetup'
import { AiSetup } from './AiSetup'
import { BatchScheduleSetup } from './BatchScheduleSetup'
import { WatchSetup } from './WatchSetup'

/** Settings cards for staff with the "App settings" permission. */
export default function AdminSetup() {
  return (
    <>
      <AttendanceSetup />
      <BatchScheduleSetup />
      <PushSetup />
      <AiSetup />
      <WatchSetup />
    </>
  )
}
