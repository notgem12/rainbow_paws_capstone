import { NextRequest, NextResponse } from 'next/server';
import { verifySecureAuth } from '@/lib/secureAuth';
import { query } from '@/lib/db';

// Maximum file size (5MB)
const MAX_FILE_SIZE = 5 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    // Use secure authentication
    const user = await verifySecureAuth(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    
    const { userId, accountType } = user;

    // Only fur parent and user accounts can upload pet images
    if (accountType !== 'user' && accountType !== 'fur_parent' && accountType !== 'personal') {
      return NextResponse.json({
        error: 'Only fur parent accounts can upload pet images'
      }, { status: 403 });
    }

    // Get form data
    const formData = await request.formData();
    const file = (formData.get('image') || formData.get('file')) as File | null; // Check both field names
    const petId = formData.get('petId') as string | null;
    const formUserId = formData.get('userId') as string | null;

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
      // Check if petId is provided and is valid
      let petIdInt = 0;
      if (petId) {
        petIdInt = parseInt(petId);
        if (isNaN(petIdInt)) {
          petIdInt = 0;
        }
      }

      // Convert file to base64 for database storage
      const arrayBuffer = await file.arrayBuffer();
      const base64Data = Buffer.from(arrayBuffer).toString('base64');
      const dataUrl = `data:${fileType};base64,${base64Data}`;

      // If petId is provided, save in database
      if (petId && !isNaN(petIdInt) && petIdInt > 0) {
        // Check if pet belongs to this user
        const petResult = await query(
          'SELECT user_id FROM pets WHERE pet_id = ?',
          [petIdInt]
        ) as any[];

        if (petResult && petResult.length > 0 && petResult[0].user_id === userId) {
          // Update pet with image data
          const updateResult = await query(
            'UPDATE pets SET photo_path = ? WHERE pet_id = ?',
            [dataUrl, petIdInt]
          );

          // Verify the update was successful
          if ((updateResult as any).affectedRows === 0) {
            return NextResponse.json({
              error: 'Failed to update pet image - pet not found'
            }, { status: 404 });
          }

          return NextResponse.json({
            success: true,
            filePath: `pet_${petIdInt}_${Date.now()}.${fileType.split('/')[1]}`,
            imageData: dataUrl,
            imagePath: dataUrl, // Include the actual image data for immediate use
            petId: petIdInt,
            message: 'Pet image uploaded and stored in database'
          });
        } else {
          return NextResponse.json({
            error: 'Pet not found or access denied'
          }, { status: 403 });
        }
      } else {
        return NextResponse.json({
          success: true,
          filePath: `temp_pet_${formUserId || userId}_${Date.now()}.${fileType.split('/')[1]}`,
          imageData: dataUrl,
          imagePath: dataUrl, // Also include imagePath for compatibility
          petId: null,
          message: 'Pet image uploaded to temporary storage'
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
    console.error('Error in pet image upload:', error);
    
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

export const config = {
  api: {
    bodyParser: false,
  },
};
