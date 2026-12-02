import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { openOwnedHttpLink } from './http-link-routing'

export function openProjectNotionPage(
  url: string,
  worktreeId: string,
  target: RuntimeClientTarget
) {
  return openOwnedHttpLink(url, {
    sourceOwner:
      target.kind === 'environment'
        ? { kind: 'runtime', runtimeEnvironmentId: target.environmentId }
        : { kind: 'local' },
    worktreeId,
    forceInApp: true,
    allowRemoteInApp: true
  })
}
