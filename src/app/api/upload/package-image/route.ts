import { NextRequest, NextResponse } from 'next/server';
import { verifySecureAuth } from '@/lib/secureAuth';
import { query } from '@/lib/db';

// Maximum file size (5MB)
const MAX_FILE_SIZE = 5 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    // Try secure authentication first
    let userId: string | number | null = null;
    let accountType: string | null = null;
    let authenticatedViaSession = false;

    const sessionUser = await verifySecureAuth(request);
    if (sessionUser) {
      authenticatedViaSession = true;
      userId = sessionUser.userId;
      accountType = sessionUser.accountType;
    }

    // Parse form data early so we can support direct userId during onboarding
    const formData = await request.formData();
    // Accept either 'file' or 'image' as the field name
    const file = (formData.get('file') || formData.get('image')) as File | null;
    const packageId = formData.get('packageId') as string | null;
    const directUserId = formData.get('userId') as string | null;

    // If not authenticated via session, allow a validated direct userId
    if (!authenticatedViaSession && directUserId) {
      try {
        const userRows = await query(
          'SELECT u.user_id, u.role, sp.provider_id FROM users u LEFT JOIN service_providers sp ON sp.user_id = u.user_id WHERE u.user_id = ?',
          [directUserId]
        ) as any[];
        if (!userRows || userRows.length === 0) {
          return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }
        if (userRows[0].role !== 'business') {
          return NextResponse.json({ error: 'Only business accounts can upload package images' }, { status: 403 });
        }
        userId = userRows[0].user_id;
        accountType = 'business';
      } catch (err) {
        console.error('Error validating direct user for package upload:', err);
        return NextResponse.json({ error: 'Failed to validate user account' }, { status: 500 });
      }
    }

    // Enforce business role now that we should have accountType
    if (accountType !== 'business') {
      return NextResponse.json({ error: 'Only business accounts can upload package images' }, { status: 403 });
    }

    // Get provider ID
    const providerResult = await query(
      'SELECT provider_id FROM service_providers WHERE user_id = ?',
      [userId]
    ) as any[];

    if (!providerResult || providerResult.length === 0) {
      return NextResponse.json({
        error: 'Service provider not found'
      }, { status: 404 });
    }

    const providerId = providerResult[0].provider_id;

    // Check if package_data table exists
    try {
      const tableExists = await query(
        "SELECT COUNT(*) as count FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'package_data'"
      ) as any[];
      
      if (!tableExists || tableExists[0].count === 0) {
        await query(`
          CREATE TABLE IF NOT EXISTS package_data (
            id INT AUTO_INCREMENT PRIMARY KEY,
            package_id INT NOT NULL,
            image_path VARCHAR(500) NOT NULL,
            display_order INT DEFAULT 1,
            image_data LONGTEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_package_id (package_id),
            INDEX idx_display_order (display_order)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
      }
    } catch (tableError) {
      console.error('Error checking/creating package_data table:', tableError);
      return NextResponse.json({
        error: 'Database configuration issue - unable to create required table'
      }, { status: 500 });
    }

    if (!file) {
      return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
    }

    // Check file size
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({
        error: 'File size exceeds the limit (5MB)'
      }, { status: 400 });
    }

    // Check file type
    const fileType = file.type;
    if (!fileType.startsWith('image/')) {
      return NextResponse.json({
        error: 'Only image files are allowed'
      }, { status: 400 });
    }

    try {
      // Check if packageId is provided and is valid
      let packageIdInt = 0;
      if (packageId) {
        packageIdInt = parseInt(packageId);
        if (isNaN(packageIdInt)) {
          packageIdInt = 0;
        }
      }

      // Convert file to base64 for database storage
      const arrayBuffer = await file.arrayBuffer();
      const base64Data = Buffer.from(arrayBuffer).toString('base64');
      const dataUrl = `data:${fileType};base64,${base64Data}`;

      // If packageId is provided, save in database
      if (packageId && !isNaN(packageIdInt)) {
        // Check if package belongs to this provider
        const packageResult = await query(
          'SELECT provider_id FROM service_packages WHERE package_id = ?',
          [packageIdInt]
        ) as any[];

        if (packageResult && packageResult.length > 0 && packageResult[0].provider_id === providerId) {
          // Get the current max display order
          const orderResult = await query(
            'SELECT COALESCE(JSON_LENGTH(images), 0) as max_order FROM service_packages WHERE package_id = ?',
            [packageIdInt]
          ) as any[];

          const displayOrder = orderResult[0].max_order ? orderResult[0].max_order + 1 : 1;

          // Save image data in database
          await query(
            'INSERT INTO package_data (package_id, image_path, display_order, image_data) VALUES (?, ?, ?, ?)',
            [packageIdInt, `package_${packageIdInt}_${Date.now()}.${fileType.split('/')[1]}`, displayOrder, dataUrl]
          );

          return NextResponse.json({
            success: true,
            filePath: dataUrl, // Return base64 data URL for frontend compatibility
            message: 'Image uploaded and stored in database'
          });
        } else {
          return NextResponse.json({
            error: 'Package not found or access denied'
          }, { status: 403 });
        }
      } else {
        return NextResponse.json({
          success: true,
          filePath: dataUrl, // Return base64 data URL as filePath for frontend compatibility
          message: 'Image converted to base64 (temporary storage)'
        });
      }

    } catch (error) {
      console.error('Error in file processing:', error);
      
      // Log additional details for debugging
      if (error instanceof Error) {
        console.error('Error details:', {
          name: error.name,
          message: error.message,
          stack: error.stack
        });
      }
      
      return NextResponse.json({
        error: 'Failed to process image',
        details: error instanceof Error ? error.message : 'Unknown error'
      }, { status: 500 });
    }
  } catch (error) {
    console.error('Error in package image upload:', error);
    
    // Log additional details for debugging
    if (error instanceof Error) {
      console.error('Error details:', {
        name: error.name,
        message: error.message,
        stack: error.stack
      });
    }
    
    return NextResponse.json({
      error: 'Failed to process file upload',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 });
  }
}
