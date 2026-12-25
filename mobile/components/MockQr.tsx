import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'

/**
 * QR demo tất định (cùng thuật toán với MockQrSvg trên web),
 * không cần thêm thư viện native như react-native-svg.
 */
export function MockQr({ seed, size = 180 }: { seed: string; size?: number }) {
  const n = 25
  const cellSize = Math.floor(size / n)
  const boardSize = cellSize * n

  const cells = useMemo(() => {
    let h = 0
    for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0
    const rand = () => {
      h = (h * 1664525 + 1013904223) >>> 0
      return h / 4294967296
    }

    const isFinder = (r: number, c: number) =>
      (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7)

    const grid: boolean[][] = []
    for (let r = 0; r < n; r++) {
      const row: boolean[] = []
      for (let c = 0; c < n; c++) {
        if (isFinder(r, c)) {
          const inFinder =
            r === 0 || r === 6 || c === 0 || c === 6 ||
            r === n - 1 || r === n - 7 || c === n - 1 || c === n - 7 ||
            (r >= 2 && r <= 4 && c >= 2 && c <= 4) ||
            (r >= 2 && r <= 4 && c >= n - 5 && c <= n - 3) ||
            (r >= n - 5 && r <= n - 3 && c >= 2 && c <= 4)
          row.push(inFinder)
        } else {
          const skip = (r % 2 === 0 && c % 4 === 0) || (r % 3 === 0 && c % 5 === 0)
          row.push(skip || rand() > 0.52)
        }
      }
      grid.push(row)
    }
    return grid
  }, [seed])

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Mã QR demo cho vé ${seed}`}
      style={styles.frame}
    >
      <View style={{ width: boardSize, height: boardSize }}>
        {cells.map((row, r) => (
          <View key={r} style={styles.row}>
            {row.map((on, c) => (
              <View
                key={c}
                style={{
                  width: cellSize,
                  height: cellSize,
                  backgroundColor: on ? '#0a0a0d' : '#ffffff',
                }}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  frame: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    alignSelf: 'center',
  },
  row: { flexDirection: 'row' },
})

