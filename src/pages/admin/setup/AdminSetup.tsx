import { AttendanceSetup } from './AttendanceSetup'
import { PushSetup } from './PushSetup'
import { AiSetup } from './AiSetup'
import { BatchScheduleSetup } from './BatchScheduleSetup'
import { WatchSetup } from './WatchSetup'
import { ProjectUrlSetup } from './ProjectUrlSetup'
import { CertificateSetup } from './CertificateSetup'
import { SignupSetup } from './SignupSetup'
import { useCan } from '../../../lib/perms'

/** Settings cards for staff with the "App settings" permission. */
export default function AdminSetup() {
  const { isSuper } = useCan()
  return (
    <>
      <ProjectUrlSetup />
      {isSuper && <SignupSetup />}
      <AttendanceSetup />
      <BatchScheduleSetup />
      <PushSetup />
      <AiSetup isSuper={isSuper} />
      <WatchSetup />
      {isSuper && <CertificateSetup />}
    </>
  )
}
