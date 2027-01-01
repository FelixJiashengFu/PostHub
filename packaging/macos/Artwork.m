#import <Cocoa/Cocoa.h>

static NSColor *color(unsigned int rgb, CGFloat alpha) {
    return [NSColor colorWithSRGBRed:((rgb >> 16) & 255) / 255.0
                               green:((rgb >> 8) & 255) / 255.0
                                blue:(rgb & 255) / 255.0
                               alpha:alpha];
}

static NSBezierPath *box(NSRect rect, CGFloat radius) {
    return [NSBezierPath bezierPathWithRoundedRect:rect xRadius:radius yRadius:radius];
}

static void paint(NSString *path, int width, int height, int scale, void (^draw)(void)) {
    NSBitmapImageRep *pixels = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL
                                                                       pixelsWide:width * scale
                                                                       pixelsHigh:height * scale
                                                                    bitsPerSample:8
                                                                  samplesPerPixel:4
                                                                         hasAlpha:YES
                                                                         isPlanar:NO
                                                                   colorSpaceName:NSCalibratedRGBColorSpace
                                                                      bytesPerRow:0
                                                                     bitsPerPixel:0];
    NSGraphicsContext *gc = [NSGraphicsContext graphicsContextWithBitmapImageRep:pixels];
    [NSGraphicsContext saveGraphicsState];
    [NSGraphicsContext setCurrentContext:gc];
    NSAffineTransform *matrix = [NSAffineTransform transform];
    [matrix scaleBy:scale];
    [matrix concat];
    draw();
    [NSGraphicsContext restoreGraphicsState];
    NSData *data = [pixels representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
    if (![data writeToFile:path atomically:YES])
        exit(1);
}

static void icon(CGFloat size) {
    NSAffineTransform *matrix = [NSAffineTransform transform];
    [matrix scaleBy:size / 1024.0];
    [matrix concat];
    NSBezierPath *base = box(NSMakeRect(99, 99, 826, 826), 185);
    [NSGraphicsContext saveGraphicsState];
    NSShadow *shadow = [NSShadow new];
    shadow.shadowBlurRadius = 36;
    shadow.shadowOffset = NSMakeSize(0, -20);
    shadow.shadowColor = color(0x102863, .3);
    [shadow set];
    [color(0x173fb6, 1) setFill];
    [base fill];
    [NSGraphicsContext restoreGraphicsState];
    [[[NSGradient alloc] initWithStartingColor:color(0x1951dd, 1)
                                   endingColor:color(0x499aff, 1)] drawInBezierPath:base angle:72];
    [color(0xffffff, .55) setStroke];
    base.lineWidth = 5;
    [base stroke];
    NSBezierPath *plane = [NSBezierPath bezierPath];
    [plane moveToPoint:NSMakePoint(228, 548)];
    [plane lineToPoint:NSMakePoint(795, 786)];
    [plane lineToPoint:NSMakePoint(590, 225)];
    [plane lineToPoint:NSMakePoint(471, 443)];
    [plane closePath];
    plane.lineJoinStyle = NSLineJoinStyleRound;
    plane.lineWidth = 41;
    [color(0xffffff, 1) set];
    [plane fill];
    [plane stroke];
    NSBezierPath *fold = [NSBezierPath bezierPath];
    [fold moveToPoint:NSMakePoint(398, 460)];
    [fold lineToPoint:NSMakePoint(724, 714)];
    [fold lineToPoint:NSMakePoint(480, 415)];
    [fold lineToPoint:NSMakePoint(414, 297)];
    [fold closePath];
    [color(0xa9d1ff, 1) setFill];
    [fold fill];
}

static void line(NSString *string, CGFloat y, CGFloat points, NSFontWeight weight, unsigned int rgb) {
    NSDictionary *attributes = @{
        NSFontAttributeName : [NSFont systemFontOfSize:points weight:weight],
        NSForegroundColorAttributeName : color(rgb, 1)
    };
    NSSize size = [string sizeWithAttributes:attributes];
    [string drawAtPoint:NSMakePoint(340 - size.width / 2, y - size.height / 2) withAttributes:attributes];
}

static void backdrop(NSString *version) {
    [[[NSGradient alloc] initWithStartingColor:color(0xcbe7ff, 1)
                                   endingColor:color(0xf8faff, 1)] drawInRect:NSMakeRect(0, 0, 680, 420) angle:43];
    for (int i = 0; i < 3; i++) {
        NSBezierPath *wave = [NSBezierPath bezierPath];
        [wave moveToPoint:NSMakePoint(-40, 110 - i * 30)];
        [wave curveToPoint:NSMakePoint(720, 180 - i * 46)
             controlPoint1:NSMakePoint(190, 215 - i * 53)
             controlPoint2:NSMakePoint(440, -120 + i * 35)];
        [wave lineToPoint:NSMakePoint(720, -30)];
        [wave lineToPoint:NSMakePoint(-40, -30)];
        [wave closePath];
        [color(i == 0 ? 0x72cdff : i == 1 ? 0x889efa : 0xffffff, .22) setFill];
        [wave fill];
    }
    line(@"PostHub", 363, 33, NSFontWeightBold, 0x10264C);
    line([NSString stringWithFormat:@"v%@    ·    Apple Silicon  +  Intel", version], 328, 13, NSFontWeightMedium,
         0x48618b);
    NSBezierPath *tray = box(NSMakeRect(60, 110, 560, 185), 36);
    [color(0xffffff, .69) setFill];
    [tray fill];
    [color(0xffffff, 1) setStroke];
    tray.lineWidth = 2;
    [tray stroke];
    NSBezierPath *arrow = [NSBezierPath bezierPath];
    [arrow moveToPoint:NSMakePoint(303, 214)];
    [arrow lineToPoint:NSMakePoint(377, 214)];
    [arrow moveToPoint:NSMakePoint(355, 237)];
    [arrow lineToPoint:NSMakePoint(378, 214)];
    [arrow lineToPoint:NSMakePoint(355, 191)];
    [color(0x245de4, 1) setStroke];
    arrow.lineCapStyle = NSLineCapStyleRound;
    arrow.lineJoinStyle = NSLineJoinStyleRound;
    arrow.lineWidth = 6;
    [arrow stroke];
    line(@"Drag PostHub to Applications", 65, 19, NSFontWeightSemibold, 0x162c55);
    line(@"将 PostHub 拖到「应用程序」", 35, 14, NSFontWeightMedium, 0x34507d);
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc != 3)
            return 1;
        NSString *dir = @(argv[1]);
        NSString *version = @(argv[2]);
        for (int scale = 1; scale <= 2; scale++) {
            NSString *suffix = scale == 1 ? @"" : @"@2x";
            for (NSNumber *item in @[ @16, @32, @128, @256, @512 ]) {
                int size = item.intValue;
                NSString *name =
                    [NSString stringWithFormat:@"PostHub.iconset/icon_%dx%d%@.png", size, size, suffix];
                paint([dir stringByAppendingPathComponent:name], size, size, scale, ^{
                    icon(size);
                });
            }
            NSString *name = [NSString stringWithFormat:@"install%@.png", suffix];
            paint([dir stringByAppendingPathComponent:name], 680, 420, scale, ^{
                backdrop(version);
            });
        }
    }
}
