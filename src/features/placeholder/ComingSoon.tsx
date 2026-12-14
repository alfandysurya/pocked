import { Card } from '../../ui/Card'

/** Stand-in for screens that arrive in later milestones. */
export default function ComingSoon({ title, milestone, children }: { title: string; milestone: string; children?: string }) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <Card>
        <p className="font-medium">Coming in {milestone}</p>
        {children ? <p className="mt-1 text-sm text-muted">{children}</p> : null}
      </Card>
    </div>
  )
}
