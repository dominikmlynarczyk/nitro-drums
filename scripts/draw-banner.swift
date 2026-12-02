import AppKit
import CoreText

let args = CommandLine.arguments
let root = args[1], out = args[2]
let W = 1600, H = 300
func color(_ hex: UInt32, _ a: CGFloat = 1) -> CGColor {
  CGColor(srgbRed: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: a)
}
let ctx = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
let rect = CGRect(x: 0, y: 0, width: W, height: H)
ctx.addPath(CGPath(roundedRect: rect, cornerWidth: 36, cornerHeight: 36, transform: nil))
ctx.clip()
let gradient = CGGradient(colorsSpace: nil, colors: [color(0x24150d), color(0x0f0a07)] as CFArray, locations: [0, 1])!
ctx.drawLinearGradient(gradient, start: CGPoint(x: 0, y: H), end: CGPoint(x: 0, y: 0), options: [])
let glow = CGGradient(colorsSpace: nil, colors: [color(0xff5a0b, 0.22), color(0xff5a0b, 0)] as CFArray, locations: [0, 1])!
ctx.drawRadialGradient(glow, startCenter: CGPoint(x: W / 2, y: H / 2), startRadius: 0, endCenter: CGPoint(x: W / 2, y: H / 2), endRadius: 620, options: [])

func image(_ path: String) -> NSImage { NSImage(contentsOfFile: root + "/" + path)! }
let logo = image("src/assets/nitro-ui-logo.svg"), sticks = image("src/assets/drums/sticks-crossed.svg")
let descriptors = CTFontManagerCreateFontDescriptorsFromURL(URL(fileURLWithPath: root + "/src/assets/fonts/Kalam-Regular.ttf") as CFURL) as! [CTFontDescriptor]
let k: CGFloat = 4.4
let hand = CTFontCreateWithFontDescriptor(descriptors[0], 36 * k, nil)
let name = CTLineCreateWithAttributedString(NSAttributedString(string: "NitroDrums", attributes: [NSAttributedString.Key(kCTFontAttributeName as String): hand, NSAttributedString.Key(kCTForegroundColorAttributeName as String): color(0xffe9d0)]))
let timesFont = CTFontCreateWithName("HelveticaNeue-Medium" as CFString, 15 * k, nil)
let times = CTLineCreateWithAttributedString(NSAttributedString(string: "×", attributes: [NSAttributedString.Key(kCTFontAttributeName as String): timesFont, NSAttributedString.Key(kCTForegroundColorAttributeName as String): color(0xffe9d0, 0.3)]))
func width(_ l: CTLine) -> CGFloat { CGFloat(CTLineGetTypographicBounds(l, nil, nil, nil)) }

let logoSize = CGSize(width: 50 * k, height: 23 * k), sticksSize = CGSize(width: 28 * k, height: 28 * k), gap = 8 * k
let total = logoSize.width + gap + width(times) + gap + sticksSize.width + gap + 4 * k + width(name)
var x = (CGFloat(W) - total) / 2
let mid = CGFloat(H) / 2
NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
logo.draw(in: CGRect(x: x, y: mid - logoSize.height / 2, width: logoSize.width, height: logoSize.height))
x += logoSize.width + gap
ctx.textPosition = CGPoint(x: x, y: mid - 5 * k)
CTLineDraw(times, ctx)
x += width(times) + gap
sticks.draw(in: CGRect(x: x, y: mid - sticksSize.height / 2, width: sticksSize.width, height: sticksSize.height))
x += sticksSize.width + gap + 4 * k
ctx.saveGState()
ctx.translateBy(x: x + width(name) / 2, y: mid)
ctx.rotate(by: 3 * .pi / 180)
ctx.textPosition = CGPoint(x: -width(name) / 2, y: -11 * k)
CTLineDraw(name, ctx)
ctx.restoreGState()
let rep = NSBitmapImageRep(cgImage: ctx.makeImage()!)
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: out))
