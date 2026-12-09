import { AttendanceSetup } from './AttendanceSetup'
import { PushSetup } from './PushSetup'

/** Settings cards for staff with the "App settings" permission. */
export default function AdminSetup() {
  return (
    <>
      <AttendanceSetup />
      <PushSetup />
    </>
  )
}
