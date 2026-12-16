// Generate PWA icons for iOS compatibility
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const inputIcon = path.join(__dirname, 'public', 'pwa', 'icon-512x512.png');
const outputDir = path.join(__dirname, 'public', 'pwa');

// Required icon sizes for iOS PWA
const sizes = [72, 96, 128, 144, 152, 167, 180, 192, 384, 512];

async function generateIcons() {
    console.log('Generating PWA icons from:', inputIcon);

    // Check if source exists
    if (!fs.existsSync(inputIcon)) {
        console.error('Source icon not found:', inputIcon);
        process.exit(1);
    }

    const inputBuffer = fs.readFileSync(inputIcon);

    for (const size of sizes) {
        const outputPath = path.join(outputDir, `icon-${size}x${size}.png`);
        if (size === 512) {
            console.log(`✓ Verified source: icon-512x512.png`);
            continue;
        }

        try {
            await sharp(inputBuffer)
                .resize(size, size, {
                    fit: 'cover',
                    position: 'center'
                })
                .toFile(outputPath);

            console.log(`✓ Generated: icon-${size}x${size}.png`);
        } catch (error) {
            console.error(`✗ Failed to generate icon-${size}x${size}.png:`, error.message);
        }
    }

    // Also create apple-touch-icon.png (180x180 is standard)
    const appleTouchIcon = path.join(outputDir, 'apple-touch-icon.png');
    await sharp(inputIcon)
        .resize(180, 180, { fit: 'cover', position: 'center' })
        .toFile(appleTouchIcon);
    console.log('✓ Generated: apple-touch-icon.png');

    // Sample top-left corner pixel so maskable safe-zone padding matches exact icon background seamlessly
    const { data: cornerPixel, info: cornerInfo } = await sharp(inputIcon)
        .extract({ left: 0, top: 0, width: 1, height: 1 })
        .raw()
        .toBuffer({ resolveWithObject: true });

    const bgColor = {
        r: cornerPixel[0] ?? 0,
        g: cornerPixel[1] ?? 53,
        b: cornerPixel[2] ?? 97,
        alpha: cornerInfo.channels >= 4 ? (cornerPixel[3] ?? 255) / 255 : 1,
    };
    console.log('✓ Sampled background RGB for maskable safe-zone:', bgColor);

    // W3C / Android Adaptive Icon safe zone is central 80% circle; scale artwork to 75% so emblem ring never clips
    const maskableTargets = [
        { canvas: 192, inner: 144, filename: 'icon-192x192-maskable.png' },
        { canvas: 512, inner: 384, filename: 'icon-512x512-maskable.png' },
    ];

    for (const target of maskableTargets) {
        const innerBuffer = await sharp(inputIcon)
            .resize(target.inner, target.inner, { fit: 'contain' })
            .png()
            .toBuffer();

        const maskableOut = path.join(outputDir, target.filename);
        await sharp({
            create: {
                width: target.canvas,
                height: target.canvas,
                channels: 4,
                background: bgColor,
            },
        })
            .composite([{ input: innerBuffer, gravity: 'center' }])
            .png()
            .toFile(maskableOut);

        console.log(`✓ Generated maskable safe-zone icon: ${target.filename}`);
    }

    // Generate white-on-transparent monochrome silhouette icons for Android status-bar notifications
    // (`DelegationService` SMALL_ICON) & Android 13+ Material You themed icons.
    // Because the source background & 3D blue glow have Red < 95 while the white crest & ring have Red 150..255,
    // smooth thresholding on the Red channel yields a crisp anti-aliased white silhouette with 0% background haze.
    const { data: srcRgba, info: srcInfo } = await sharp(inputIcon)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

    const monoFullBuf = Buffer.alloc(srcRgba.length);
    const LOW_R = 115;
    const HIGH_R = 205;
    for (let i = 0; i < srcRgba.length; i += 4) {
        const red = srcRgba[i];
        const srcA = srcRgba[i + 3] / 255;
        let norm = (red - LOW_R) / (HIGH_R - LOW_R);
        if (norm < 0) norm = 0;
        else if (norm > 1) norm = 1;
        monoFullBuf[i] = 255;
        monoFullBuf[i + 1] = 255;
        monoFullBuf[i + 2] = 255;
        monoFullBuf[i + 3] = Math.round(norm * srcA * 255);
    }

    const monoBasePng = await sharp(monoFullBuf, {
        raw: { width: srcInfo.width, height: srcInfo.height, channels: 4 },
    })
        .png()
        .toBuffer();

    const monochromeTargets = [
        { canvas: 192, inner: 156, filename: 'icon-192x192-monochrome.png' },
        { canvas: 512, inner: 416, filename: 'icon-512x512-monochrome.png' },
    ];

    for (const target of monochromeTargets) {
        const innerMono = await sharp(monoBasePng)
            .resize(target.inner, target.inner, { fit: 'contain' })
            .png()
            .toBuffer();

        const monoOut = path.join(outputDir, target.filename);
        await sharp({
            create: {
                width: target.canvas,
                height: target.canvas,
                channels: 4,
                background: { r: 0, g: 0, b: 0, alpha: 0 },
            },
        })
            .composite([{ input: innerMono, gravity: 'center' }])
            .png()
            .toFile(monoOut);

        console.log(`✓ Generated monochrome silhouette icon: ${target.filename}`);
    }

    console.log('\n✅ All icons generated successfully!');
}

generateIcons().catch(console.error);
