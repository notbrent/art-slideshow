import CoreGraphics
import Foundation
import ImageIO

struct InputItem: Decodable {
  let id: String
  let url: String
  let isPortrait: Bool
}

struct PixelStats: Encodable {
  let id: String
  let luma: Int
  let lumaP95: Int
  let palette: [String]
  let focalY: Double
}

func hexString(_ r: Int, _ g: Int, _ b: Int) -> String {
  return String(format: "#%02x%02x%02x", max(0, min(255, r)), max(0, min(255, g)), max(0, min(255, b)))
}

func analyzeImageData(_ data: Data, id: String, isPortrait: Bool) -> PixelStats? {
  guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
  let opts: [CFString: Any] = [
    kCGImageSourceCreateThumbnailFromImageAlways: true,
    kCGImageSourceThumbnailMaxPixelSize: 64,
    kCGImageSourceCreateThumbnailWithTransform: true,
  ]
  guard let thumb = CGImageSourceCreateThumbnailAtIndex(source, 0, opts as CFDictionary) else { return nil }

  let w = 32
  let h = 32
  var rgba = [UInt8](repeating: 0, count: w * h * 4)
  let colorSpace = CGColorSpaceCreateDeviceRGB()
  guard let ctx = CGContext(
    data: &rgba,
    width: w,
    height: h,
    bitsPerComponent: 8,
    bytesPerRow: w * 4,
    space: colorSpace,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  ) else { return nil }

  ctx.interpolationQuality = .medium
  ctx.draw(thumb, in: CGRect(x: 0, y: 0, width: w, height: h))

  var lumas = [Double]()
  lumas.reserveCapacity(w * h)
  var sumLuma = 0.0

  // 3-bucket palette quantization (dark/mid/accent by quantized 4-bit RGB bins)
  var bins: [Int: (count: Int, r: Int, g: Int, b: Int, satSum: Double)] = [:]

  // Vertical edge/contrast energy per row to estimate focalY (salient subject center)
  var rowEnergy = [Double](repeating: 0, count: h)

  for y in 0..<h {
    for x in 0..<w {
      let idx = (y * w + x) * 4
      let r = Int(rgba[idx])
      let g = Int(rgba[idx + 1])
      let b = Int(rgba[idx + 2])
      let l = (0.2126 * Double(r) + 0.7152 * Double(g) + 0.0722 * Double(b)) / 255.0
      lumas.append(l)
      sumLuma += l

      let maxC = max(r, max(g, b))
      let minC = min(r, min(g, b))
      let sat = maxC > 0 ? Double(maxC - minC) / Double(maxC) : 0.0

      // 3-bit per channel bin (512 bins)
      let key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5)
      if var existing = bins[key] {
        existing.count += 1
        existing.r += r
        existing.g += g
        existing.b += b
        existing.satSum += sat
        bins[key] = existing
      } else {
        bins[key] = (1, r, g, b, sat)
      }

      if x > 0 && y > 0 {
        let leftIdx = (y * w + (x - 1)) * 4
        let upIdx = ((y - 1) * w + x) * 4
        let dx = abs(r - Int(rgba[leftIdx])) + abs(g - Int(rgba[leftIdx + 1])) + abs(b - Int(rgba[leftIdx + 2]))
        let dy = abs(r - Int(rgba[upIdx])) + abs(g - Int(rgba[upIdx + 1])) + abs(b - Int(rgba[upIdx + 2]))
        rowEnergy[y] += Double(dx + dy)
      }
    }
  }

  lumas.sort()
  let meanLuma = Int((sumLuma / Double(lumas.count) * 100.0).rounded())
  let p95Idx = min(lumas.count - 1, Int(Double(lumas.count) * 0.95))
  let p95Luma = Int((lumas[p95Idx] * 100.0).rounded())

  // Sort color bins by frequency for dominant & secondary, and by count * saturation for accent
  let sortedByFreq = bins.values.sorted { $0.count > $1.count }
  func avgHex(_ b: (count: Int, r: Int, g: Int, b: Int, satSum: Double)) -> String {
    return hexString(b.r / b.count, b.g / b.count, b.b / b.count)
  }
  func dist(_ a: (count: Int, r: Int, g: Int, b: Int, satSum: Double), _ b: (count: Int, r: Int, g: Int, b: Int, satSum: Double)) -> Int {
    let dr = a.r / a.count - b.r / b.count
    let dg = a.g / a.count - b.g / b.count
    let db = a.b / a.count - b.b / b.count
    return dr * dr + dg * dg + db * db
  }

  let domBin = sortedByFreq.first ?? (1, 24, 24, 24, 0)
  let secBin = sortedByFreq.dropFirst().first { dist($0, domBin) > 1200 } ?? sortedByFreq.dropFirst().first ?? domBin
  let accBin = bins.values
    .filter { $0.count >= 6 && dist($0, domBin) > 900 }
    .max { (Double($0.count) * (0.25 + $0.satSum / Double($0.count))) < (Double($1.count) * (0.25 + $1.satSum / Double($1.count))) }
    ?? secBin

  // Weighted vertical center of visual energy (clamped to sane portrait/landscape range)
  var totalE = 0.0
  var weightedY = 0.0
  for y in 2..<(h - 2) {
    let e = rowEnergy[y]
    totalE += e
    weightedY += e * (Double(y) / Double(h - 1))
  }
  var focalY = totalE > 0 ? weightedY / totalE : (isPortrait ? 0.34 : 0.48)
  if isPortrait {
    // Bias slightly upward for portraits so heads/eyes remain safely inside 16:9 Fill crops.
    focalY = min(0.55, max(0.20, focalY * 0.78 + 0.06))
  } else {
    focalY = min(0.68, max(0.30, focalY))
  }
  focalY = (focalY * 100.0).rounded() / 100.0

  return PixelStats(
    id: id,
    luma: meanLuma,
    lumaP95: p95Luma,
    palette: [avgHex(domBin), avgHex(secBin), avgHex(accBin)],
    focalY: focalY
  )
}

guard CommandLine.arguments.count >= 3 else {
  fputs("Usage: analyze-pixels <input.json> <output.json>\n", stderr)
  exit(1)
}

let inputPath = CommandLine.arguments[1]
let outputPath = CommandLine.arguments[2]
let inputData = try Data(contentsOf: URL(fileURLWithPath: inputPath))
let items = try JSONDecoder().decode([InputItem].self, from: inputData)

let config = URLSessionConfiguration.ephemeral
config.httpMaximumConnectionsPerHost = 24
config.timeoutIntervalForRequest = 12
config.timeoutIntervalForResource = 20
config.httpAdditionalHeaders = ["User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"]
let session = URLSession(configuration: config)

let lock = NSLock()
var results: [PixelStats] = []
results.reserveCapacity(items.count)
var doneCount = 0
var failCount = 0

let semaphore = DispatchSemaphore(value: 48)
let group = DispatchGroup()

for item in items {
  semaphore.wait()
  group.enter()
  guard let url = URL(string: item.url) else {
    semaphore.signal()
    group.leave()
    continue
  }
  let task = session.dataTask(with: url) { data, resp, _ in
    defer {
      semaphore.signal()
      group.leave()
    }
    let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
    if status == 200, let data = data, let stats = analyzeImageData(data, id: item.id, isPortrait: item.isPortrait) {
      lock.lock()
      results.append(stats)
      doneCount += 1
      let c = doneCount
      lock.unlock()
      if c % 500 == 0 {
        fputs("Analyzed \(c)/\(items.count) (failed \(failCount))...\n", stderr)
      }
    } else {
      lock.lock()
      failCount += 1
      lock.unlock()
    }
  }
  task.resume()
}

group.wait()
fputs("Finished: \(results.count) analyzed, \(failCount) failed out of \(items.count)\n", stderr)

let outData = try JSONEncoder().encode(results)
try outData.write(to: URL(fileURLWithPath: outputPath))
