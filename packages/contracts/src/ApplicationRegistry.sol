// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./CommitReveal.sol";

/**
 * @title ApplicationRegistry
 * @dev Manages visa application lifecycle with commit-reveal scheme
 */
contract ApplicationRegistry {
    enum ApplicationStatus {
        Pending,
        Submitted,
        UnderReview,
        Approved,
        Rejected,
        Cancelled
    }

    struct Application {
        bytes32 applicationId;
        address applicant;
        bytes32[] pageCommitments; // page_1 through page_5
        ApplicationStatus status;
        uint256 fee;
        uint256 createdAt;
        uint256 submittedAt;
    }

    CommitReveal public commitReveal;
    uint256 public applicationFee; // Fee in wei
    uint256 public applicationCount;

    // Mapping: applicationId => Application
    mapping(bytes32 => Application) public applications;
    // Mapping: applicant => applicationIds[]
    mapping(address => bytes32[]) public applicantApplications;

    event ApplicationCreated(
        bytes32 indexed applicationId,
        address indexed applicant,
        uint256 fee
    );
    event PageCommitmentSubmitted(
        bytes32 indexed applicationId,
        uint8 pageNumber,
        bytes32 commitment
    );
    event ApplicationSubmitted(bytes32 indexed applicationId);
    event ApplicationStatusChanged(
        bytes32 indexed applicationId,
        ApplicationStatus newStatus
    );

    constructor(address _commitReveal, uint256 _applicationFee) {
        commitReveal = CommitReveal(_commitReveal);
        applicationFee = _applicationFee;
    }

    /**
     * @dev Create a new visa application
     * @param applicationId Unique application identifier (UUID as bytes32)
     */
    function createApplication(bytes32 applicationId) external payable {
        require(
            applications[applicationId].applicant == address(0),
            "Application already exists"
        );
        require(msg.value >= applicationFee, "Insufficient fee");

        applications[applicationId] = Application({
            applicationId: applicationId,
            applicant: msg.sender,
            pageCommitments: new bytes32[](5), // 5 pages
            status: ApplicationStatus.Pending,
            fee: msg.value,
            createdAt: block.timestamp,
            submittedAt: 0
        });

        applicantApplications[msg.sender].push(applicationId);
        applicationCount++;

        emit ApplicationCreated(applicationId, msg.sender, msg.value);
    }

    /**
     * @dev Submit a page commitment for an application
     * @param applicationId The application ID
     * @param pageNum Page number (1-5)
     * @param commitment The commitment hash for the page
     */
    function submitPageCommitment(
        bytes32 applicationId,
        uint8 pageNum,
        bytes32 commitment
    ) external {
        Application storage app = applications[applicationId];
        require(app.applicant == msg.sender, "Not applicant");
        require(app.status == ApplicationStatus.Pending, "Application not pending");
        require(pageNum >= 1 && pageNum <= 5, "Invalid page number");

        // Store commitment in CommitReveal contract
        commitReveal.commit(
            keccak256(abi.encodePacked(applicationId, pageNum)),
            commitment
        );

        app.pageCommitments[pageNum - 1] = commitment;

        emit PageCommitmentSubmitted(applicationId, pageNum, commitment);
    }

    /**
     * @dev Finalize and submit the application
     * @param applicationId The application ID
     */
    function finalizeApplication(bytes32 applicationId) external {
        Application storage app = applications[applicationId];
        require(app.applicant == msg.sender, "Not applicant");
        require(app.status == ApplicationStatus.Pending, "Application not pending");

        // Verify all pages have commitments
        for (uint8 i = 0; i < 5; i++) {
            require(
                app.pageCommitments[i] != bytes32(0),
                "Missing page commitment"
            );
        }

        app.status = ApplicationStatus.Submitted;
        app.submittedAt = block.timestamp;

        emit ApplicationSubmitted(applicationId);
        emit ApplicationStatusChanged(applicationId, ApplicationStatus.Submitted);
    }

    /**
     * @dev Update application status (authority only)
     * @param applicationId The application ID
     * @param newStatus The new status
     */
    function updateApplicationStatus(
        bytes32 applicationId,
        ApplicationStatus newStatus
    ) external {
        // TODO: Add access control for authorities
        Application storage app = applications[applicationId];
        require(app.applicant != address(0), "Application not found");
        require(app.status != ApplicationStatus.Cancelled, "Application cancelled");

        app.status = newStatus;
        emit ApplicationStatusChanged(applicationId, newStatus);
    }

    /**
     * @dev Get application details
     * @param applicationId The application ID
     * @return The application struct
     */
    function getApplication(
        bytes32 applicationId
    ) external view returns (Application memory) {
        return applications[applicationId];
    }

    /**
     * @dev Get all applications for an applicant
     * @param applicant The applicant address
     * @return Array of application IDs
     */
    function getApplicantApplications(
        address applicant
    ) external view returns (bytes32[] memory) {
        return applicantApplications[applicant];
    }
}

