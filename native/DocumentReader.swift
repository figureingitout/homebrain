internal import ExpoModulesCore
import PDFKit
import UIKit
import Vision

/// Reads PDFs and pictures on the phone, so a document never has to go to an online converter.
final class DocumentReader: Module {
  public func definition() -> ExpoModulesCore.ModuleDefinition {
    Name("DocumentReader")

    // Returns one string per page. Scanned pages have no text in them, so those go through text recognition.
    AsyncFunction("readPdf") { (url: URL, maxScannedPages: Int) -> [String: Any] in
      guard let document = PDFDocument(url: url) else {
        throw Exception(name: "ERR_PDF", description: "This PDF can't be opened.")
      }
      if document.isLocked {
        throw Exception(name: "ERR_PDF_LOCKED", description: "This PDF is locked with a password.")
      }
      var pages: [String] = []
      var scanned = 0
      var skipped = 0
      for index in 0..<document.pageCount {
        autoreleasepool {
          guard let page = document.page(at: index) else {
            pages.append("")
            return
          }
          var text = (page.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
          if text.isEmpty {
            if scanned < maxScannedPages {
              scanned += 1
              text = Self.recognizeText(on: page)
            } else {
              skipped += 1
            }
          }
          pages.append(text)
        }
      }
      return ["pages": pages, "skipped": skipped]
    }

    // Shrinks any picture iOS can open (HEIC, PNG…) to a JPEG that Ollama accepts.
    AsyncFunction("readImage") { (url: URL, maxSide: Double) -> String in
      guard let image = UIImage(contentsOfFile: url.path) else {
        throw Exception(name: "ERR_IMAGE", description: "This picture can't be opened.")
      }
      let scale = min(1, maxSide / Double(max(image.size.width, image.size.height)))
      let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
      let format = UIGraphicsImageRendererFormat()
      format.scale = 1
      let data = UIGraphicsImageRenderer(size: size, format: format).jpegData(withCompressionQuality: 0.7) { _ in
        image.draw(in: CGRect(origin: .zero, size: size))
      }
      return data.base64EncodedString()
    }
  }

  private static func recognizeText(on page: PDFPage) -> String {
    let bounds = page.bounds(for: .mediaBox)
    let longest = max(bounds.width, bounds.height)
    guard longest > 0 else { return "" }
    let scale = 2200 / longest
    let size = CGSize(width: bounds.width * scale, height: bounds.height * scale)
    guard let image = page.thumbnail(of: size, for: .mediaBox).cgImage else { return "" }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    try? VNImageRequestHandler(cgImage: image).perform([request])
    return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
  }
}
