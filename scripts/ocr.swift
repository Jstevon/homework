import Foundation
import Vision
import ImageIO

let url = URL(fileURLWithPath: CommandLine.arguments[1])
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
let supported = try request.supportedRecognitionLanguages()
request.recognitionLanguages = ["zh-Hans", "zh-Hant", "en-US"].filter { supported.contains($0) }
try VNImageRequestHandler(url: url).perform([request])
let lines = (request.results ?? []).compactMap { item -> [String: Any]? in
    guard let text = item.topCandidates(1).first else { return nil }
    let r = item.boundingBox
    return ["text": text.string, "confidence": text.confidence, "x": r.minX, "y": 1-r.maxY, "w": r.width, "h": r.height]
}
try FileHandle.standardOutput.write(contentsOf: JSONSerialization.data(withJSONObject: lines))
