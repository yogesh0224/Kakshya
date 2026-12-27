import { Navigate, useParams } from 'react-router-dom'

// Old notification links resolve to the class, where access is checked afresh.
export default function StudentLiveJoinPage() {
  const { classId } = useParams()
  return <Navigate replace to={'/student/classes/' + encodeURIComponent(classId)} />
}
