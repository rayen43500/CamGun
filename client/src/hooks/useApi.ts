import { useCallback, useEffect, useState } from 'react'
import { api, messageOf } from '../lib/api'

export function useApi<T>(path: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const reload = useCallback(
    () =>
      api<T>(path).then(
        (d) => {
          setData(d)
          setError('')
        },
        (err) => setError(messageOf(err)),
      ),
    [path],
  )
  useEffect(() => void reload(), [reload])
  return { data, error, reload }
}
