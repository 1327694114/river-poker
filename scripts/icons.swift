// Rebuild the checked-in PWA icons with Swift on macOS, optionally also making a Dock icon set.
import AppKit

let svg = try String(contentsOfFile: "scripts/icon.svg", encoding: .utf8)
func render(_ name: String, _ pixels: Int, _ radius: Int = 0, _ scale: Double = 1, inset: Int = 0) throws {
    let source = svg.replacingOccurrences(of: "rx=\"0\"", with: "rx=\"\(radius)\"")
        .replacingOccurrences(of: "scale(1)", with: "scale(\(scale))")
    let icon = NSImage(data: Data(source.utf8))!
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
    let rect = NSRect(x: 0, y: 0, width: pixels, height: pixels)
    NSColor.clear.setFill()
    rect.fill(using: .copy)
    icon.draw(in: rect.insetBy(dx: CGFloat(inset), dy: CGFloat(inset)))
    NSGraphicsContext.restoreGraphicsState()
    try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: name + ".png"))
}
let fm = FileManager.default
if CommandLine.arguments.count > 1 {
    let dir = CommandLine.arguments[1]
    try fm.createDirectory(atPath: dir, withIntermediateDirectories: true)
    for size in [16, 32, 128, 256, 512] {
        for factor in [1, 2] {
            let pixels = size * factor
            let suffix = factor == 1 ? "" : "@2x"
            try render("\(dir)/icon_\(size)x\(size)\(suffix)", pixels, 114, 1, inset: pixels / 12)
        }
    }
} else {
    try fm.createDirectory(atPath: "public/icons", withIntermediateDirectories: true)
    try render("public/icons/apple-touch-icon", 180)
    try render("public/icons/river-192", 192, 108)
    try render("public/icons/river-512", 512, 108)
    try render("public/icons/maskable-512", 512, 0, 0.94)
}
