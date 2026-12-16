import { memberOf } from '../../utils/shape'
import type { Method, Service } from './types'

/**
 * Replaces the method `name` of `service` with the one `wrap` builds around the plugin's own,
 * which `wrap` receives already bound to `service`.
 *
 * @param source - How a refusal names the service.
 * @throws `TypeError` when `service` has no method `name`.
 */
export function wrapMethod(
  service: Service,
  name: string,
  source: string,
  wrap: (original: Method) => Method
): void {
  const original = memberOf(service, name, source)
  if (typeof original !== 'function') {
    throw new TypeError(`unexpected shape of ${source}`)
  }
  service[name] = wrap((...args) => Reflect.apply(original, service, args))
}
