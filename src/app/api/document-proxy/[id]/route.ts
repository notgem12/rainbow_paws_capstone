import { NextRequest, NextResponse } from 'next/server';
import { verifySecureAuth } from '@/lib/secureAuth';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Verify authentication
    const authResult = await verifySecureAuth(request);
    if (!authResult) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const resolvedParams = await params;
    const documentId = resolvedParams.id;

    if (!documentId) {
      return NextResponse.json({ error: 'Document ID is required' }, { status: 400 });
    }

    // Get the document URL from the database based on documentId
    // This is a simplified implementation - you might need to adjust based on your document storage structure
    const { query } = await import('@/lib/db/query');
    
    // Try to find the document in different tables
    let documentPath = null;
    
    // Check in service_providers table
    const serviceProviderQuery = `
      SELECT business_permit_path, bir_certificate_path, government_id_path
      FROM service_providers sp
      JOIN users u ON sp.user_id = u.user_id
      WHERE u.user_id = ?
    `;
    
    const serviceProviderResult = await query(serviceProviderQuery, [parseInt(authResult.userId)]) as any[];
    
    if (serviceProviderResult && serviceProviderResult.length > 0) {
      const provider = serviceProviderResult[0];
      // Check if any of the document paths match the documentId
      if (provider.business_permit_path && provider.business_permit_path.includes(documentId)) {
        documentPath = provider.business_permit_path;
      } else if (provider.bir_certificate_path && provider.bir_certificate_path.includes(documentId)) {
        documentPath = provider.bir_certificate_path;
      } else if (provider.government_id_path && provider.government_id_path.includes(documentId)) {
        documentPath = provider.government_id_path;
      }
    }

    if (!documentPath) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 });
    }

    // Process the document path to create the proper URL
    let documentUrl = '';
    
    if (documentPath.startsWith('https://') && documentPath.includes('.public.blob.vercel-storage.com')) {
      documentUrl = documentPath;
    } else if (documentPath.includes('documents/') || documentPath.includes('business/') || documentPath.includes('businesses/')) {
      const cleanUrl = documentPath.startsWith('/') ? documentPath.substring(1) : documentPath;
      documentUrl = `/api/image/${cleanUrl}`;
    } else if (documentPath.includes('/uploads/')) {
      const uploadPath = documentPath.substring(documentPath.indexOf('/uploads/') + '/uploads/'.length);
      documentUrl = `/api/image/${uploadPath}`;
    } else {
      documentUrl = `/api/image/documents/${documentPath}`;
    }

    // Return a redirect to the actual document URL
    return NextResponse.redirect(new URL(documentUrl, request.url));

  } catch (error) {
    console.error('Document proxy error:', error);
    return NextResponse.json(
      { error: 'Failed to proxy document' },
      { status: 500 }
    );
  }
}
